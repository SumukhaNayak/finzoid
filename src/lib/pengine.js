// Portfolio engine shared by Portfolio Lab and Paper Trading: data alignment, performance, VaR/ES,
// backtests, risk contributions, stress tests, volatility models, optimisation and goal simulation.
// Everything runs in the browser on daily closes (stocks use adjusted closes, funds use NAV). While a market is
// trading, today's delayed price is added as the newest day, so values and reports are up to about 15 minutes old.
import { load } from './data.js';
import { ready as liveReady, quote as liveQuote } from './live.js';
import { normInv, chi2Sf, cholesky, mean, std, quantile } from './math.js';

export const RF = 0.065; // risk-free rate used for Sharpe and alpha (approx. 1-year T-bill)

// ---------------------------------------------------------------- data
let metaP = null;
export function meta() {
  if (!metaP) metaP = Promise.all([load('portal/universe'), load('portal/cal'), load('insights/mf/index').catch(() => ({ funds: [] })), load('us/index').catch(() => ({ rows: [] })), liveReady().catch(() => null)])
    .then(([u, cal0, mf, us]) => {
      // today's session, when delayed NSE prices for it are in
      const q = liveQuote('NIFTY50'), cal = cal0.slice();
      if (q && q.date > cal[cal.length - 1]) cal.push(q.date);
      return {
      cal, liveDay: cal.length > cal0.length ? cal[cal.length - 1] : null,
      stocks: u.series,
      funds: mf.funds,
      us: us.rows,
      byId: new Map([...u.series.map((s) => [s.t, { id: s.t, name: s.n, kind: s.g === 'Index' ? 'index' : s.g === 'Gold & FX' ? 'gold/fx' : 'stock', sector: s.s }]),
        ...mf.funds.map((f) => ['MF:' + f.code, { id: 'MF:' + f.code, name: f.name.replace(/ - Direct Plan.*$/i, '').replace(/\s*\(erstwhile[^)]*\)/i, ''), kind: 'fund', sector: f.cat, house: f.house }]),
        ...us.rows.map((r) => ['US:' + r.t, { id: 'US:' + r.t, name: r.n + ' (US, in Rs)', kind: 'US stock', sector: r.s }])]),
    }; });
  return metaP;
}

const seriesCache = new Map();
// newer delayed prices: read the series again next time they are needed
if (typeof window !== 'undefined') window.addEventListener('finzoid-live', () => { seriesCache.clear(); metaP = null; });
// Map date -> price for one asset id ('INFY' or 'MF:118632').
export function priceMap(id) {
  if (!seriesCache.has(id)) {
    seriesCache.set(id, (async () => {
      const { cal, liveDay } = await meta();
      const m = new Map();
      const last = () => [...m.keys()].pop() || '';
      if (id.startsWith('US:')) {
        // US prices converted to rupees with the USD/INR rate of the same day (or the last known one)
        const [ucal, r, fx] = await Promise.all([load('us/cal'), load('us/px/' + id.slice(3)), priceMap('USDINR')]);
        const fxs = [...fx.entries()];
        let j = 0, rate = null;
        ucal.forEach((d, i) => {
          while (j < fxs.length && fxs[j][0] <= d) { rate = fxs[j][1]; j++; }
          const v = r.a[i] ?? r.c[i];
          if (v != null && rate != null) m.set(d, v * rate);
        });
        const q = liveQuote(id), fq = liveQuote('USDINR');
        if (q && q.date > last() && rate != null) m.set(q.date, q.p * (fq ? fq.p : rate));
      } else if (id.startsWith('MF:')) {
        const r = await load('insights/mf/' + id.slice(3));
        r.d.forEach((d, i) => { if (r.nav[i] != null) m.set(d, r.nav[i]); });
      } else {
        const r = await load('portal/px/' + id);
        r.c.forEach((c, i) => { const v = r.a ? r.a[i] ?? c : c; if (v != null) m.set(cal[r.s + i], v); });
        const q = liveQuote(id);
        if (q && liveDay && q.date === liveDay && q.date > last()) m.set(q.date, q.p);
      }
      return m;
    })());
  }
  return seriesCache.get(id);
}

// Align assets on NSE trading days from `start`. Funds can miss a day on holidays: carry the last NAV for up to 3 days.
export async function align(ids, start = '2000-01-01', bench = 'NIFTY50') {
  const { cal } = await meta();
  const all = [...ids, bench];
  const maps = await Promise.all(all.map(priceMap));
  const fill = maps.map((m) => {
    const out = new Array(cal.length).fill(null);
    let last = null, age = 99;
    for (let i = 0; i < cal.length; i++) {
      const v = m.get(cal[i]);
      if (v != null) { last = v; age = 0; } else age++;
      out[i] = age <= 3 ? last : null;
    }
    return out;
  });
  const dates = [], P = all.map(() => []);
  for (let i = 0; i < cal.length; i++) {
    if (cal[i] < start) continue;
    if (fill.every((f) => f[i] != null)) { dates.push(cal[i]); fill.forEach((f, j) => P[j].push(f[i])); }
  }
  const R = P.map((p) => p.slice(1).map((v, i) => v / p[i] - 1));
  return { dates, P: P.slice(0, -1), R: R.slice(0, -1), bench: { P: P[P.length - 1], R: R[R.length - 1] }, maps };
}

// ---------------------------------------------------------------- performance
export const portRets = (R, w) => R[0].map((_, t) => { let s = 0; for (let i = 0; i < w.length; i++) s += w[i] * R[i][t]; return s; });

export function growth(r, start = 100) { const out = [start]; for (const x of r) out.push(out[out.length - 1] * (1 + x)); return out; }

export function drawdowns(r) {
  let peak = 1, v = 1, mdd = 0; const dd = [0];
  for (const x of r) { v *= 1 + x; if (v > peak) peak = v; const d = v / peak - 1; dd.push(d); if (d < mdd) mdd = d; }
  return { dd, mdd };
}

export function stats(r, rb) {
  const n = r.length, yrs = n / 252;
  const tot = r.reduce((a, x) => a * (1 + x), 1);
  const cagr = Math.pow(tot, 1 / yrs) - 1;
  const vol = std(r) * Math.sqrt(252);
  const mu = mean(r) * 252;
  const down = Math.sqrt(r.reduce((a, x) => a + Math.min(0, x) ** 2, 0) / n) * Math.sqrt(252);
  const { mdd } = drawdowns(r);
  const out = { n, yrs, tot: tot - 1, cagr, vol, sharpe: (mu - RF) / vol, sortino: (mu - RF) / down, mdd, calmar: cagr / -mdd, best: Math.max(...r), worst: Math.min(...r) };
  if (rb) {
    const mb = mean(rb), mr = mean(r);
    let sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) { sxy += (rb[i] - mb) * (r[i] - mr); sxx += (rb[i] - mb) ** 2; }
    const beta = sxy / sxx, a = mr - beta * mb;
    let sse = 0, sst = 0, te = [];
    for (let i = 0; i < n; i++) { const e = r[i] - a - beta * rb[i]; sse += e * e; sst += (r[i] - mr) ** 2; te.push(r[i] - rb[i]); }
    const seA = Math.sqrt(sse / (n - 2) * (1 / n + mb * mb / sxx));
    out.beta = beta; out.alpha = a * 252; out.alphaT = a / seA; out.r2 = 1 - sse / sst;
    out.te = std(te) * Math.sqrt(252); out.ir = (mean(te) * 252) / out.te;
    const bt = rb.reduce((acc, x) => acc * (1 + x), 1);
    out.bcagr = Math.pow(bt, 1 / yrs) - 1; out.bvol = std(rb) * Math.sqrt(252);
  }
  return out;
}

export function rolling(r, rb, win = 252, step = 5) {
  const d = [], vol = [], beta = [], ret = [];
  for (let e = win; e <= r.length; e += step) {
    const a = r.slice(e - win, e), b = rb.slice(e - win, e);
    const ma = mean(a), mb = mean(b);
    let sxy = 0, sxx = 0; for (let i = 0; i < win; i++) { sxy += (a[i] - ma) * (b[i] - mb); sxx += (b[i] - mb) ** 2; }
    d.push(e); vol.push(std(a) * Math.sqrt(252)); beta.push(sxy / sxx); ret.push(a.reduce((x, y) => x * (1 + y), 1) - 1);
  }
  return { idx: d, vol, beta, ret };
}

export function yearly(dates, r) {
  const m = new Map();
  r.forEach((x, i) => { const y = dates[i + 1].slice(0, 4); m.set(y, (m.get(y) ?? 1) * (1 + x)); });
  return [...m].map(([y, v]) => [y, v - 1]);
}

// ---------------------------------------------------------------- VaR and ES (losses as positive fractions)
export function ewmaSigma(r, lam = 0.94) {
  let v = r.slice(0, 30).reduce((a, x) => a + x * x, 0) / Math.min(30, r.length);
  const s = [];
  for (const x of r) { s.push(Math.sqrt(v)); v = lam * v + (1 - lam) * x * x; }
  return { path: s, next: Math.sqrt(v) };
}

function esOf(sorted, varLoss) { const tail = sorted.filter((x) => x <= -varLoss); return tail.length ? -mean(tail) : varLoss; }

export function varAll(r, R, w, q = 0.99, seed = 11) {
  const s = Float64Array.from(r).sort();
  const hv = -quantile(s, 1 - q);
  const m = mean(r), sd = std(r), z = normInv(q);
  const pv = z * sd - m;
  const pes = sd * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) / (1 - q) - m;
  // filtered historical simulation: standardise each day by its EWMA volatility, rescale by tomorrow's
  const { path, next } = ewmaSigma(r);
  const zs = Float64Array.from(r.map((x, i) => x / path[i])).sort();
  const fv = -quantile(zs, 1 - q) * next;
  const fes = esOf(Array.from(zs).map((x) => x * next), fv);
  // Monte Carlo with Student-t (5 degrees of freedom) shocks on the asset covariance: fatter tails than normal
  const n = w.length, T = R[0].length;
  const mu = R.map((x) => mean(x));
  const C = R.map((a, i) => R.map((b, j) => { let c = 0; for (let t = 0; t < T; t++) c += (a[t] - mu[i]) * (b[t] - mu[j]); return c / (T - 1); }));
  const L = cholesky(C);
  const rnd = mulberry(seed), N = 20000, nu = 5, sc = Math.sqrt((nu - 2) / nu), sims = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const e = Array.from({ length: n }, () => gauss(rnd));
    let chi = 0; for (let j = 0; j < nu; j++) { const g = gauss(rnd); chi += g * g; }
    const f = sc / Math.sqrt(chi / nu);
    let p = 0;
    for (let i = 0; i < n; i++) { let x = 0; for (let j = 0; j <= i; j++) x += L[i][j] * e[j]; p += w[i] * (mu[i] + x * f); }
    sims[k] = p;
  }
  sims.sort();
  const mv = -quantile(sims, 1 - q);
  return [
    { m: 'Historical simulation', v: hv, es: esOf(s, hv), note: `Worst ${Math.round((1 - q) * 100)}% of the ${r.length} past days, no assumptions.` },
    { m: 'Parametric (normal)', v: pv, es: pes, note: 'Mean and standard deviation only. Understates fat tails.' },
    { m: 'Filtered historical', v: fv, es: fes, note: 'Past shocks rescaled to today\'s EWMA volatility. Reacts fastest.' },
    { m: 'Monte Carlo (Student-t)', v: mv, es: esOf(Array.from(sims), mv), note: '20,000 draws on the asset covariance with fat-tailed shocks.' },
  ];
}

// Kupiec proportion-of-failures test of a rolling historical 99% VaR over the last `test` days.
export function kupiec(r, win = 500, test = 250, q = 0.99) {
  const start = Math.max(win, r.length - test);
  let x = 0, n = 0; const lines = [];
  for (let t = start; t < r.length; t++) {
    const v = -quantile(r.slice(t - win, t), 1 - q);
    const br = r[t] < -v; if (br) x++; n++; lines.push([t, -v, r[t], br]);
  }
  const p = 1 - q, ph = x / n;
  const ll0 = (n - x) * Math.log(1 - p) + x * Math.log(p);
  const ll1 = (x > 0 && x < n) ? (n - x) * Math.log(1 - ph) + x * Math.log(ph) : 0;
  const LR = -2 * (ll0 - ll1);
  return { x, n, expected: n * p, LR, p: chi2Sf(Math.max(LR, 0), 1), lines };
}

export function covMatrix(R, ann = 252) {
  const mu = R.map((x) => mean(x)), T = R[0].length;
  return R.map((a, i) => R.map((b, j) => { let c = 0; for (let t = 0; t < T; t++) c += (a[t] - mu[i]) * (b[t] - mu[j]); return c / (T - 1) * ann; }));
}
export function corrMatrix(R) { const C = covMatrix(R, 1); return C.map((row, i) => row.map((c, j) => c / Math.sqrt(C[i][i] * C[j][j]))); }

// Parametric risk contributions: share of portfolio variance coming from each holding.
export function riskContrib(R, w) {
  const C = covMatrix(R);
  const Cw = C.map((row) => row.reduce((a, c, j) => a + c * w[j], 0));
  const varP = w.reduce((a, x, i) => a + x * Cw[i], 0);
  return { vol: Math.sqrt(varP), share: w.map((x, i) => x * Cw[i] / varP), mvol: Cw.map((c) => c / Math.sqrt(varP)), C };
}

// ---------------------------------------------------------------- stress tests
export const SCENARIOS = [
  { n: 'Covid crash', a: '2020-02-19', b: '2020-03-23', d: 'From the pre-Covid high to the March 2020 low.' },
  { n: 'Worst Covid day', a: '2020-03-23', b: '2020-03-23', d: '23 Mar 2020, NIFTY\'s biggest one-day fall in the data.' },
  { n: 'Covid recovery', a: '2020-03-24', b: '2020-12-31', d: 'The rebound: did the portfolio recover as fast as it fell?' },
  { n: '2022 rate hikes', a: '2022-01-18', b: '2022-06-17', d: 'Global rate hikes and the Russia-Ukraine war.' },
  { n: 'Election result day', a: '2024-06-04', b: '2024-06-04', d: '4 Jun 2024, results came in below exit polls.' },
  { n: 'Sep 2024 to Feb 2025 fall', a: '2024-09-27', b: '2025-02-28', d: 'Foreign selling and earnings downgrades after the record high.' },
  { n: 'Adani-Hindenburg', a: '2023-01-25', b: '2023-02-28', d: 'Short-seller report on the Adani group.' },
  { n: 'IL&FS crisis', a: '2018-08-29', b: '2018-10-26', d: 'IL&FS defaults and the NBFC funding squeeze.' },
  { n: 'Demonetisation', a: '2016-11-09', b: '2016-12-26', d: 'Rs 500 and Rs 1,000 notes withdrawn on 8 Nov 2016.' },
  { n: 'China devaluation', a: '2015-08-11', b: '2015-08-24', d: 'Yuan devaluation and the 24 Aug 2015 global sell-off.' },
];

// Return of today's weights through a past window. Assets with no data then use beta x NIFTY (marked as proxy).
export async function stress(ids, w, betas) {
  const { cal } = await meta();
  const nifty = await priceMap('NIFTY50');
  const maps = await Promise.all(ids.map(priceMap));
  const ret = (m, a, b) => {
    const ia = cal.findIndex((d) => d >= a);
    let ib = -1; for (let i = cal.length - 1; i >= 0; i--) if (cal[i] <= b) { ib = i; break; }
    if (ia < 1 || ib < ia) return null;
    let p0 = null, p1 = null;
    for (let i = ia - 1; i >= Math.max(0, ia - 5) && p0 == null; i--) p0 = m.get(cal[i]) ?? null;
    for (let i = ib; i >= ia && p1 == null; i--) p1 = m.get(cal[i]) ?? null;
    return p0 && p1 ? p1 / p0 - 1 : null;
  };
  return SCENARIOS.map((s) => {
    const nr = ret(nifty, s.a, s.b);
    let port = 0, proxy = 0;
    const per = ids.map((id, i) => {
      let r = ret(maps[i], s.a, s.b), px = false;
      if (r == null && nr != null) { r = betas[i] * nr; px = true; proxy++; }
      port += w[i] * (r ?? 0);
      return { id, r, px };
    });
    return { ...s, nifty: nr, port, per, proxy };
  }).filter((s) => s.nifty != null);
}

// ---------------------------------------------------------------- volatility models (daily variance forecasts)
export function volModels(r, test = 250) {
  const n = r.length, split = n - test;
  const fit = r.slice(0, split);
  const v0 = mean(fit.map((x) => x * x));
  // EWMA
  const ew = []; let v = v0; for (let t = 0; t < n; t++) { ew.push(v); v = 0.94 * v + 0.06 * r[t] * r[t]; } const ewN = v;
  // GARCH(1,1) with variance targeting, grid maximum likelihood on the fitting sample
  let best = null;
  for (let a = 0.02; a <= 0.25; a += 0.01) for (let b = 0.6; b < 0.99 - a; b += 0.01) {
    const om = v0 * (1 - a - b); let h = v0, ll = 0;
    for (const x of fit) { ll += -Math.log(h) - x * x / h; h = om + a * x * x + b * h; }
    if (!best || ll > best.ll) best = { a, b, om, ll };
  }
  const ga = []; let hg = v0; for (let t = 0; t < n; t++) { ga.push(hg); hg = best.om + best.a * r[t] * r[t] + best.b * hg; } const gaN = hg;
  // HAR on squared returns: next-day variance on 1-, 5- and 22-day averages (Corsi 2009), fitted by OLS
  const sq = r.map((x) => x * x);
  const avg = (t, k) => { let s = 0; for (let i = t - k + 1; i <= t; i++) s += sq[i]; return s / k; };
  const X = [], Y = [];
  for (let t = 22; t < split - 1; t++) { X.push([1, avg(t, 1), avg(t, 5), avg(t, 22)]); Y.push(sq[t + 1]); }
  const beta = olsSolve(X, Y);
  const har = new Array(n).fill(null);
  for (let t = 22; t < n; t++) { const f = beta[0] + beta[1] * avg(t - 1, 1) + beta[2] * avg(t - 1, 5) + beta[3] * avg(t - 1, 22); har[t] = Math.max(f, v0 * 0.05); }
  const harN = Math.max(beta[0] + beta[1] * avg(n - 1, 1) + beta[2] * avg(n - 1, 5) + beta[3] * avg(n - 1, 22), v0 * 0.05);
  // out-of-sample QLIKE over the test window (lower is better)
  const ql = (f) => { let s = 0; for (let t = split; t < n; t++) s += Math.log(f[t]) + sq[t] / f[t]; return s / test; };
  const score = { EWMA: ql(ew), 'GARCH(1,1)': ql(ga), HAR: ql(har) };
  return { ew, ga, har, next: { EWMA: ewN, 'GARCH(1,1)': gaN, HAR: harN }, score, garch: best, har_b: beta, split };
}
function olsSolve(X, y) {
  const k = X[0].length, A = Array.from({ length: k }, () => new Array(k).fill(0)), v = new Array(k).fill(0);
  for (let i = 0; i < X.length; i++) for (let a = 0; a < k; a++) { v[a] += X[i][a] * y[i]; for (let b = 0; b < k; b++) A[a][b] += X[i][a] * X[i][b]; }
  for (let i = 0; i < k; i++) { let p = i; for (let j = i + 1; j < k; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; [v[i], v[p]] = [v[p], v[i]];
    for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c < k; c++) A[j][c] -= f * A[i][c]; v[j] -= f * v[i]; } }
  const x = new Array(k).fill(0);
  for (let i = k - 1; i >= 0; i--) { let s = v[i]; for (let j = i + 1; j < k; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}

// ---------------------------------------------------------------- optimisation (long only, weight cap)
function capSimplex(w, cap) {
  let x = w.map((v) => Math.max(v, 0)); const s0 = x.reduce((a, b) => a + b, 0) || 1; x = x.map((v) => v / s0);
  for (let it = 0; it < 50; it++) {
    let over = 0, freeSum = 0;
    x = x.map((v) => { if (v > cap) { over += v - cap; return cap; } return v; });
    x.forEach((v) => { if (v < cap) freeSum += v; });
    if (over < 1e-12) break;
    x = x.map((v) => (v < cap ? v + over * (freeSum > 0 ? v / freeSum : 1 / x.length) : v));
  }
  return x;
}
export function optimise(R, cap = 0.4, shrink = 0.5) {
  const n = R.length;
  const C = covMatrix(R);
  const raw = R.map((x) => mean(x) * 252);
  const grand = mean(raw);
  const mu = raw.map((m) => shrink * grand + (1 - shrink) * m); // shrink means towards the average: sample means are noisy
  const pv = (w) => { let s = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) s += w[i] * w[j] * C[i][j]; return s; };
  const pr = (w) => w.reduce((a, x, i) => a + x * mu[i], 0);
  const sh = (w) => (pr(w) - RF) / Math.sqrt(pv(w));
  const grad = (f, w) => w.map((_, i) => { const e = 1e-5, a = w.slice(), b = w.slice(); a[i] += e; b[i] -= e; return (f(a) - f(b)) / (2 * e); });
  const run = (f, sign) => {
    let w = capSimplex(new Array(n).fill(1 / n), cap);
    for (let it = 0; it < 400; it++) {
      const g = grad(f, w), gm = Math.max(...g.map(Math.abs)) || 1, eta = 0.3 * Math.pow(0.01 / 0.3, it / 399);
      w = capSimplex(w.map((x, i) => Math.max(x, 1e-6) * Math.exp(sign * eta * g[i] / gm)), cap);
    }
    return w;
  };
  const minv = run(pv, -1);
  const maxs = n > 1 ? run(sh, 1) : [1];
  let rp = new Array(n).fill(1 / n);
  for (let it = 0; it < 300; it++) {
    const Cw = C.map((row) => row.reduce((a, c, j) => a + c * rp[j], 0));
    const tot = rp.reduce((a, x, i) => a + x * Cw[i], 0);
    rp = rp.map((x, i) => x * Math.sqrt((tot / n) / Math.max(x * Cw[i], 1e-12)));
    const s = rp.reduce((a, b) => a + b, 0); rp = rp.map((x) => x / s);
  }
  const eq = new Array(n).fill(1 / n);
  const rnd = mulberry(5), cloud = [];
  for (let k = 0; k < 2500; k++) {
    let w = Array.from({ length: n }, () => -Math.log(rnd() + 1e-12)); const s = w.reduce((a, b) => a + b, 0); w = w.map((x) => x / s);
    cloud.push([Math.sqrt(pv(w)), pr(w), sh(w)]);
  }
  const desc = (w) => ({ w, ret: pr(w), vol: Math.sqrt(pv(w)), sharpe: sh(w) });
  return { mu, C, cloud, sets: { 'Minimum risk': desc(minv), 'Best Sharpe': desc(maxs), 'Risk parity': desc(rp), 'Equal weight': desc(eq) }, desc };
}

// ---------------------------------------------------------------- goal planner (block bootstrap of 21-day returns)
export function goalSim(r, { lump, sip, years, stepUp = 0, paths = 4000, seed = 3 }) {
  const blocks = [];
  for (let i = 0; i + 21 <= r.length; i += 1) blocks.push(r.slice(i, i + 21).reduce((a, x) => a * (1 + x), 1) - 1);
  const rnd = mulberry(seed), months = Math.round(years * 12);
  const ends = new Float64Array(paths), fan = Array.from({ length: months + 1 }, () => []);
  for (let p = 0; p < paths; p++) {
    let v = lump, s = sip;
    fan[0].push(v);
    for (let m = 1; m <= months; m++) {
      v = v * (1 + blocks[Math.floor(rnd() * blocks.length)]) + s;
      if (m % 12 === 0) s *= 1 + stepUp;
      if (p < 1500) fan[m].push(v);
    }
    ends[p] = v;
  }
  let invested = lump, s = sip; for (let m = 1; m <= months; m++) { invested += s; if (m % 12 === 0) s *= 1 + stepUp; }
  const pct = (q) => fan.map((a) => quantile(a, q));
  return { ends: Array.from(ends).sort((a, b) => a - b), invested, p10: pct(0.1), p50: pct(0.5), p90: pct(0.9), months, nBlocks: blocks.length };
}

// ---------------------------------------------------------------- random numbers
export function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function gauss(rnd) { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); }
