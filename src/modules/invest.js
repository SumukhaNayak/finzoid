// Investments: portfolio construction, a bond lab, a market regime monitor and an investor allocation planner,
// all on real NSE, gold, G-sec and S&P 500 (INR) series.
import { h, panel, chartBox, kpis, slider, seg, select, check, button, table, read, debounce, downloadCSV, numInput } from '../lib/ui.js';
import { draw, colors, line, bars, vline, hline, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import * as M from '../lib/math.js';
import { fmt, pct, spct, int, rs } from '../lib/format.js';
import { getMe, setMe } from '../lib/store.js';

export const meta = {
  title: 'Investments',
  sub: 'Build portfolios, price bonds, read the market regime and match investors to assets, on 2015–2026 Indian market data.',
  tabs: [['optimizer', 'Portfolio optimizer'], ['bonds', 'Bond lab'], ['regime', 'Market regime'], ['planner', 'Investor planner'], ['loans', 'Loans and EMI']],
};

export async function render(root, tab) {
  return ({ optimizer, bonds, regime, planner, loans }[tab] || optimizer)(root);
}

const SHORT = (n) => (n === 'NIFTY 50' ? n : n.replace('NIFTY ', '')).replace(' (GOLDBEES)', '').replace(' (INR)', '').replace('GS 10YR', 'G-SEC 10Y');

// ------------------------------------------------------------------ shared helpers
function monthly(d, names, from, to) {
  // month-end levels, then simple monthly returns; only months where every chosen series has data
  const idx = [];
  for (let i = 0; i < d.date.length; i++) {
    const nx = d.date[i + 1];
    if (d.date[i] < from || d.date[i] > to) continue;
    if (!nx || nx.slice(0, 7) !== d.date[i].slice(0, 7)) idx.push(i);
  }
  const lv = (n, i) => { const v = d.series[n]; for (let k = i; k > i - 6 && k >= 0; k--) if (v[k] != null) return v[k]; return null; };
  const R = names.map(() => []), dates = [];
  for (let j = 1; j < idx.length; j++) {
    const row = names.map((n) => { const a = lv(n, idx[j - 1]), b = lv(n, idx[j]); return a && b ? b / a - 1 : null; });
    if (row.some((x) => x == null)) continue;
    row.forEach((x, k) => R[k].push(x)); dates.push(d.date[idx[j]].slice(0, 7));
  }
  return { R, dates };
}
function covMat(R) {
  const n = R.length, T = R[0].length, mu = R.map((r) => M.mean(r));
  return R.map((a, i) => R.map((b, j) => { let s = 0; for (let t = 0; t < T; t++) s += (a[t] - mu[i]) * (b[t] - mu[j]); return s / (T - 1); }));
}
const mv = (A, x) => A.map((r) => r.reduce((s, v, j) => s + v * x[j], 0));
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
function inv(A) { const n = A.length; const cols = []; for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; cols.push(M.solve(A, e)); } return A.map((_, i) => cols.map((c) => c[i])); }
// projection onto {sum w = 1, lo <= w <= cap}
function project(v, cap, lo = 0) {
  const f = (t) => v.reduce((s, x) => s + Math.min(Math.max(x - t, lo), cap), 0) - 1;
  const t = M.bisect(f, Math.min(...v) - 2, Math.max(...v) + 2, 1e-12);
  return v.map((x) => Math.min(Math.max(x - t, lo), cap));
}
// maximise w'mu - (lam/2) w'Sw over the capped simplex (projected gradient with backtracking)
function meanVar(mu, S, lam, cap, w0) {
  let w = w0 ? w0.slice() : project(mu.map(() => 1 / mu.length), cap);
  const L = Math.max(...S.map((r) => r.reduce((s, v) => s + Math.abs(v), 0))) * lam + 1e-9;
  let step = 1 / L;
  for (let it = 0; it < 600; it++) {
    const g = mu.map((m, i) => m - lam * mv(S, w)[i]);
    const nw = project(w.map((x, i) => x + step * g[i]), cap);
    const diff = Math.max(...nw.map((x, i) => Math.abs(x - w[i])));
    w = nw; if (diff < 1e-9) break;
  }
  return w;
}
function riskParity(S, b) {
  // cyclical coordinate descent: find y > 0 with y_i (S y)_i = b_i, then normalise (Griveau-Billion, Richard and Roncalli, 2013)
  const n = S.length; const y = S.map((r, i) => 1 / Math.sqrt(r[i]));
  for (let it = 0; it < 500; it++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      let c = 0; for (let j = 0; j < n; j++) if (j !== i) c += S[i][j] * y[j];
      const ny = (-c + Math.sqrt(c * c + 4 * S[i][i] * b[i])) / (2 * S[i][i]);
      moved = Math.max(moved, Math.abs(ny - y[i]) / ny); y[i] = ny;
    }
    if (moved < 1e-10) break;
  }
  const s = M.sum(y); return y.map((x) => x / s);
}
function stats(w, mu, S, rf) { const r = dot(w, mu), v = Math.sqrt(dot(w, mv(S, w))); return { r, v, sh: (r - rf) / v }; }
function perf(series, rfM = 0) {
  // series: monthly returns
  let v = 1, peak = 1, mdd = 0; const path = [1];
  for (const r of series) { v *= 1 + r; peak = Math.max(peak, v); mdd = Math.min(mdd, v / peak - 1); path.push(v); }
  const yrs = series.length / 12;
  const cagr = Math.pow(v, 1 / yrs) - 1, vol = M.std(series) * Math.sqrt(12);
  return { cagr, vol, sharpe: (M.mean(series) * 12 - rfM * 12) / vol, mdd, path };
}

const DEF_ASSETS = ['NIFTY 50', 'NIFTY BANK', 'NIFTY IT', 'NIFTY PHARMA', 'NIFTY FMCG', 'NIFTY METAL', 'NIFTY GS 10YR', 'GOLD (GOLDBEES)', 'S&P 500 (INR)'];

// ------------------------------------------------------------------ 1. Optimizer
async function optimizer(root) {
  const d = await load('market');
  const C = colors();
  const names = Object.keys(d.series).filter((n) => n !== 'INDIA VIX' && !['NIFTY MIDCAP 100', 'NIFTY SMLCAP 100', 'NIFTY MEDIA'].includes(n));
  const sel = new Set(DEF_ASSETS.filter((n) => names.includes(n)));
  const st = { split: '2022-01', cap: 0.4, rf: 0.065, est: 'hist', shrink: 0.5, view1: { a: 'GOLD (GOLDBEES)', b: 'NIFTY 50', q: 0.02, conf: 0.5 }, useView: true };
  const k = kpis([]);
  const chk = h('div', { class: 'row-flex' });
  names.forEach((n) => chk.append(check({ label: SHORT(n), value: sel.has(n), onChange: (on) => { on ? sel.add(n) : sel.delete(n); upd(); } })));
  const months = [...new Set(d.date.map((x) => x.slice(0, 7)))].filter((m) => m >= '2017-01' && m <= '2025-06');
  const p0 = panel({ title: 'Assets and estimation', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Weights are chosen with data <b>before</b> the split month and then held (rebalanced monthly) <b>after</b> it, so the test is out of sample. Long only, with a cap on any one asset. Expected returns: plain history, history shrunk towards the average (James–Stein style), or Black–Litterman (market prior plus your view).' }),
    chk, h('div', { class: 'controls row' },
      select({ label: 'Split: estimate before, test after', options: months.filter((m) => m.endsWith('-01') || m.endsWith('-07')), value: st.split, onChange: (v) => { st.split = v; upd(); } }),
      slider({ label: 'Maximum weight in one asset', min: 0.15, max: 1, step: 0.05, value: st.cap, fmt: (v) => pct(v, 0), onInput: (v) => { st.cap = v; upd(); } }),
      slider({ label: 'Risk-free rate', min: 0.03, max: 0.09, step: 0.0025, value: st.rf, fmt: (v) => pct(v, 2), onInput: (v) => { st.rf = v; upd(); } }),
      select({ label: 'Expected returns', options: [['hist', 'Historical mean'], ['shrink', 'Shrunk to the average'], ['bl', 'Black–Litterman']], value: st.est, onChange: (v) => { st.est = v; upd(); } }),
      slider({ label: 'Shrinkage', min: 0, max: 1, step: 0.05, value: st.shrink, fmt: (v) => pct(v, 0), onInput: (v) => { st.shrink = v; upd(); } })));
  const pBL = panel({ title: 'Black–Litterman view', badge: 'live', span: 12 });
  pBL.body.append(h('p', { class: 'desc', html: 'The prior is the return each asset needs to justify equal weights (reverse optimisation, risk aversion 2.5). Your view: asset A beats asset B by Q a year, held with a confidence from 0 (ignore) to 1 (certain). Only used when Expected returns = Black–Litterman.' }),
    h('div', { class: 'controls row' },
      select({ label: 'Asset A', options: names, value: st.view1.a, onChange: (v) => { st.view1.a = v; upd(); } }),
      select({ label: 'beats asset B', options: names, value: st.view1.b, onChange: (v) => { st.view1.b = v; upd(); } }),
      slider({ label: 'by Q a year', min: -0.1, max: 0.1, step: 0.005, value: st.view1.q, fmt: (v) => spct(v, 1), onInput: (v) => { st.view1.q = v; upd(); } }),
      slider({ label: 'Confidence', min: 0.05, max: 0.95, step: 0.05, value: st.view1.conf, fmt: (v) => pct(v, 0), onInput: (v) => { st.view1.conf = v; upd(); } })));
  const p1 = panel({ title: 'Efficient frontier (estimation period)', badge: 'live', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Weights', badge: 'live', span: 5 });
  const c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'Out-of-sample growth of Rs 100', sub: 'after the split, monthly rebalancing', badge: 'live', span: 7 });
  const c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Out-of-sample results', badge: 'live', span: 5, actions: [button('CSV', () => downloadCSV('portfolio_weights.csv', lastW), 'sm')] });
  const tb = h('div'); p4.body.append(tb);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, pBL.el, p1.el, p2.el, p3.el, p4.el),
    h('p', { class: 'desc' }, 'Theory: Markowitz (1952) mean–variance; Sharpe (1964) and Tobin (1958) for the tangency portfolio; Black and Litterman (1992), He and Litterman (1999); Maillard, Roncalli and Teiletche (2010) for risk parity, solved by the method of Griveau-Billion, Richard and Roncalli (2013); DeMiguel, Garlappi and Uppal (2009) on why 1/N is hard to beat out of sample. Implementation: Sumukha K Nayak.')));
  let lastW = [];
  const upd = debounce(() => {
    const A = [...sel];
    if (A.length < 2) { k.update([{ l: 'Choose at least two assets', v: '–' }]); return; }
    const est = monthly(d, A, '2015-01-01', st.split + '-01');
    const test = monthly(d, A, st.split + '-01', '2100-01-01');
    if (est.dates.length < 24 || test.dates.length < 6) { k.update([{ l: 'Not enough months', v: '–' }]); return; }
    const S = covMat(est.R).map((r) => r.map((x) => x * 12));
    let mu = est.R.map((r) => M.mean(r) * 12);
    const n = A.length, eq = A.map(() => 1 / n);
    if (st.est === 'shrink') { const g = M.mean(mu); mu = mu.map((m) => (1 - st.shrink) * m + st.shrink * g); }
    let blNote = '';
    if (st.est === 'bl') {
      const delta = 2.5, tau = 0.05;
      const pi = mv(S, eq).map((x) => delta * x + st.rf);
      const ia = A.indexOf(st.view1.a), ib = A.indexOf(st.view1.b);
      if (ia >= 0 && ib >= 0 && ia !== ib) {
        const P = A.map((_, i) => (i === ia ? 1 : i === ib ? -1 : 0));
        const omega = (tau * dot(P, mv(S, P))) * (1 - st.view1.conf) / st.view1.conf;
        const tS = S.map((r) => r.map((x) => x * tau)), itS = inv(tS);
        const Mx = itS.map((r, i) => r.map((x, j) => x + P[i] * P[j] / omega));
        const rhs = mv(itS, pi).map((x, i) => x + P[i] * st.view1.q / omega);
        mu = M.solve(Mx, rhs);
        blNote = `prior gap ${spct(pi[ia] - pi[ib], 1)} → posterior ${spct(mu[ia] - mu[ib], 1)}`;
      } else { mu = pi; blNote = 'view ignored: choose two different selected assets'; }
    }
    const cap = Math.max(st.cap, 1 / n + 1e-9);
    // frontier by sweeping risk aversion
    const lams = [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 40, 80, 200, 1000];
    const front = []; let w = null;
    for (const l of lams) { w = meanVar(mu, S, l, cap, w); front.push({ l, w: w.slice(), ...stats(w, mu, S, st.rf) }); }
    const wMin = meanVar(mu.map(() => 0), S, 1, cap);
    let best = front[0]; for (const f of front) if (f.sh > best.sh) best = f;
    // refine tangency with golden search over log lambda
    const tg = M.golden((x) => -stats(meanVar(mu, S, Math.exp(x), cap), mu, S, st.rf).sh, Math.log(0.1), Math.log(2000), 1e-3);
    const wTan = meanVar(mu, S, Math.exp(tg), cap);
    const wRP = riskParity(S, A.map(() => 1 / n));
    const ports = [['Equal weight (1/N)', eq], ['Minimum variance', wMin], ['Maximum Sharpe', wTan], ['Risk parity', wRP]];
    const R = monthly(d, A, '2015-01-01', '2100-01-01'); // not used for tests, only for cloud
    void R;
    // random portfolios for the cloud
    const rg = M.rng(5), cloud = [];
    for (let i = 0; i < 1500; i++) { let x = A.map(() => -Math.log(rg.u ? rg.u() : Math.random())); const s = M.sum(x); x = x.map((v) => v / s); cloud.push(stats(x, mu, S, st.rf)); }
    const ps = ports.map(([nm, ww]) => ({ nm, w: ww, ...stats(ww, mu, S, st.rf) }));
    draw(c1, [
      { type: 'scatter', mode: 'markers', x: cloud.map((c) => c.v), y: cloud.map((c) => c.r), marker: { size: 4, color: cloud.map((c) => c.sh), colorscale: [[0, withAlpha(C.c[0], 0.15)], [1, withAlpha(C.c[0], 0.7)]] }, name: 'Random portfolios', hoverinfo: 'skip' },
      { type: 'scatter', mode: 'lines', x: front.map((f) => f.v), y: front.map((f) => f.r), line: { color: C.accent, width: 2.2 }, name: 'Efficient frontier', hovertemplate: 'vol %{x:.1%}<br>return %{y:.1%}<extra></extra>' },
      { type: 'scatter', mode: 'lines', x: [0, best.v * 1.6], y: [st.rf, st.rf + stats(wTan, mu, S, st.rf).sh * best.v * 1.6], line: { color: C.text2, width: 1, dash: 'dot' }, name: 'Capital market line', hoverinfo: 'skip' },
      ...ps.map((p, i) => ({ type: 'scatter', mode: 'markers', x: [p.v], y: [p.r], name: p.nm, marker: { size: 12, color: C.c[(i + 1) % 8], symbol: ['circle', 'diamond', 'star', 'square'][i], line: { width: 1.5, color: C.panel } }, hovertemplate: `${p.nm}<br>vol %{x:.1%}<br>return %{y:.1%}<br>Sharpe ${fmt(p.sh, 2)}<extra></extra>` })),
      { type: 'scatter', mode: 'markers+text', x: A.map((_, i) => Math.sqrt(S[i][i])), y: mu, text: A.map(SHORT), textposition: 'top center', textfont: { size: 9.5, color: C.muted }, marker: { size: 6, color: C.muted }, name: 'Single assets', hovertemplate: '%{text}<br>vol %{x:.1%}<br>return %{y:.1%}<extra></extra>' },
    ], { xaxis: { title: { text: 'volatility a year (estimation period)' }, tickformat: '.0%', rangemode: 'tozero' }, yaxis: { title: { text: 'expected return a year' }, tickformat: '.0%' }, hovermode: 'closest', legend: { orientation: 'h', y: -0.22 } });
    draw(c2, ps.map((p, i) => ({ type: 'bar', orientation: 'h', y: A.map(SHORT), x: p.w, name: p.nm, marker: { color: C.c[(i + 1) % 8] }, hovertemplate: `${p.nm}<br>%{y}: %{x:.1%}<extra></extra>` })),
      { barmode: 'group', xaxis: { tickformat: '.0%' }, yaxis: { autorange: 'reversed' }, legend: { orientation: 'h', y: -0.15 }, margin: { l: 90 } });
    // out of sample
    const rows = ps.map((p) => {
      const ser = test.dates.map((_, t) => p.w.reduce((s, x, i) => s + x * test.R[i][t], 0));
      return { nm: p.nm, ...perf(ser, st.rf / 12), ser };
    });
    const nifty = A.includes('NIFTY 50') ? perf(test.R[A.indexOf('NIFTY 50')], st.rf / 12) : null;
    draw(c3, [...rows.map((r, i) => line(['start', ...test.dates], r.path.map((x) => x * 100), r.nm, C.c[(i + 1) % 8])),
      ...(nifty ? [line(['start', ...test.dates], nifty.path.map((x) => x * 100), 'NIFTY 50 alone', C.text2, { line: { color: C.text2, width: 1.2, dash: 'dot' } })] : [])],
    { yaxis: { title: { text: 'value' } }, hovermode: 'x unified', xaxis: { type: 'category', nticks: 10 } });
    tb.innerHTML = '';
    tb.append(table({
      columns: [{ key: 'nm', label: 'Portfolio' }, { key: 'cagr', label: 'CAGR', num: true, fmt: (v) => pct(v, 1) }, { key: 'vol', label: 'Vol', num: true, fmt: (v) => pct(v, 1) }, { key: 'sharpe', label: 'Sharpe', num: true, fmt: (v) => fmt(v, 2) }, { key: 'mdd', label: 'Max DD', num: true, fmt: (v) => pct(v, 1), cls: () => 'n neg' }],
      rows: [...rows, ...(nifty ? [{ nm: 'NIFTY 50 alone', ...nifty }] : [])], maxHeight: 300,
    }));
    const bestOOS = rows.slice().sort((a, b) => b.sharpe - a.sharpe)[0];
    const tan = rows[2];
    p4.body.querySelector('.read')?.remove();
    p4.body.append(read(`Best out-of-sample Sharpe: <b>${bestOOS.nm}</b> (${fmt(bestOOS.sharpe, 2)}). In the estimation period maximum Sharpe looked best by design; after the split it scored ${fmt(tan.sharpe, 2)}. Estimated returns are noisy, so the portfolios that lean on them usually lose ground out of sample, while minimum variance and risk parity use only risk, which is easier to estimate.`));
    lastW = A.map((a, i) => ({ asset: a, ...Object.fromEntries(ps.map((p) => [p.nm, +p.w[i].toFixed(4)])) }));
    k.update([
      { l: 'Estimation months', v: String(est.dates.length), d: `${est.dates[0]} to ${est.dates.at(-1)}` },
      { l: 'Test months', v: String(test.dates.length), d: `${test.dates[0]} to ${test.dates.at(-1)}` },
      { l: 'Max-Sharpe, in sample', v: fmt(stats(wTan, mu, S, st.rf).sh, 2), tone: 'acc' },
      { l: 'Max-Sharpe, out of sample', v: fmt(tan.sharpe, 2), tone: tan.sharpe < stats(wTan, mu, S, st.rf).sh ? 'neg' : 'pos' },
      { l: '1/N, out of sample', v: fmt(rows[0].sharpe, 2) },
      ...(blNote ? [{ l: 'Black–Litterman', v: 'on', d: blNote }] : []),
    ]);
  }, 120);
  upd();
}

// ------------------------------------------------------------------ 2. Bond lab
function bondCF(face, cpn, T, freq) {
  const n = Math.max(1, Math.round(T * freq)), c = face * cpn / freq, cf = [];
  for (let i = 1; i <= n; i++) cf.push({ t: i / freq, c: c + (i === n ? face : 0) });
  return cf;
}
function priceY(cf, y, freq) { return cf.reduce((s, x) => s + x.c / Math.pow(1 + y / freq, x.t * freq), 0); }
function measures(cf, y, freq) {
  const P = priceY(cf, y, freq);
  let mac = 0, cx = 0;
  for (const x of cf) { const df = Math.pow(1 + y / freq, -x.t * freq); mac += x.t * x.c * df; cx += x.c * df * x.t * (x.t + 1 / freq); }
  mac /= P; const mod = mac / (1 + y / freq); const conv = cx / (P * (1 + y / freq) ** 2);
  return { P, mac, mod, conv, dv01: mod * P * 1e-4 };
}
function ytm(cf, P, freq) { return M.bisect((y) => priceY(cf, y, freq) - P, -0.05, 1, 1e-12); }
function ns(t, b0, b1, b2, tau) { const x = t / tau; const f = x < 1e-8 ? 1 : (1 - Math.exp(-x)) / x; return b0 + b1 * f + b2 * (f - Math.exp(-x)); }

async function bonds(root) {
  const C = colors();
  const B = { face: 100, cpn: 0.0718, T: 10, freq: 2, y: 0.0739, shock: 100 };
  const k = kpis([]);
  const p0 = panel({ title: 'Bond calculator', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Starts with a 10-year G-sec paying 7.18% half-yearly, priced at a 7.39% yield (the 10-year yield on 29 Oct 2026; type today\'s yield to update it). <b>Macaulay duration</b> is the average time to the cash flows, weighted by present value. <b>Modified duration</b> is the % price fall for a 1-point rise in yield. <b>Convexity</b> corrects for the curve in the price–yield line. <b>DV01</b> is the rupee change for 0.01% (1 basis point).' }),
    h('div', { class: 'controls row' },
      numInput({ label: 'Face value', suffix: 'Rs', value: B.face, onChange: (v) => { B.face = v; upd(); } }),
      slider({ label: 'Coupon', min: 0, max: 0.15, step: 0.0005, value: B.cpn, fmt: (v) => pct(v, 2), onInput: (v) => { B.cpn = v; upd(); } }),
      slider({ label: 'Years to maturity', min: 0.5, max: 40, step: 0.5, value: B.T, fmt: (v) => v + 'y', onInput: (v) => { B.T = v; upd(); } }),
      seg({ label: 'Payments a year', options: [[1, '1'], [2, '2'], [4, '4']], value: B.freq, onChange: (v) => { B.freq = +v; upd(); } }),
      slider({ label: 'Yield to maturity', min: 0.005, max: 0.15, step: 0.0005, value: B.y, fmt: (v) => pct(v, 2), onInput: (v) => { B.y = v; upd(); } }),
      slider({ label: 'Yield shock (bp)', min: -300, max: 300, step: 5, value: B.shock, fmt: (v) => (v > 0 ? '+' : '') + v, onInput: (v) => { B.shock = v; upd(); } })));
  const p1 = panel({ title: 'Price against yield', sub: 'exact vs duration vs duration + convexity', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Present value of each cash flow', sub: 'the balance point is the Macaulay duration', span: 5 });
  const c2 = chartBox('tall'); p2.body.append(c2);
  // Nelson–Siegel
  const pts = [[0.25, 0.0610], [1, 0.0640], [2, 0.0665], [5, 0.0705], [10, 0.0739], [30, 0.0755]];
  const p3 = panel({ title: 'Yield curve: Nelson–Siegel fit', badge: 'ext', span: 7 });
  const ptBox = h('div', { class: 'controls row' });
  const c3 = chartBox(); p3.body.append(h('p', { class: 'desc', html: 'The points are <b>illustrative</b>, not market quotes: only the 10-year (7.39%, 29 Oct 2026) is a market figure, and the short end is set near the 6.00% repo rate. Type in today\'s FBIL or CCIL yields to fit the real curve. The fit chooses the decay τ by search and the three betas by least squares. β0 = long-run level, β1 = short minus long (slope), β2 = hump.' }), ptBox, c3);
  const p4 = panel({ title: 'Immunisation: fund a payment with two bonds', span: 5 });
  const imm = { L: 100, H: 7, s: 2, l: 20 };
  const immBox = h('div', { class: 'controls row' },
    numInput({ label: 'Payment due', suffix: 'Rs crore', value: imm.L, onChange: (v) => { imm.L = v; upd(); } }),
    slider({ label: 'Due in (years)', min: 1, max: 15, step: 0.5, value: imm.H, fmt: (v) => v + 'y', onInput: (v) => { imm.H = v; upd(); } }),
    slider({ label: 'Short bond maturity', min: 0.5, max: 10, step: 0.5, value: imm.s, fmt: (v) => v + 'y', onInput: (v) => { imm.s = v; upd(); } }),
    slider({ label: 'Long bond maturity', min: 5, max: 40, step: 1, value: imm.l, fmt: (v) => v + 'y', onInput: (v) => { imm.l = v; upd(); } }));
  const c4 = chartBox(); p4.body.append(h('p', { class: 'desc' }, 'Choose amounts in a short and a long bond so that the value and the duration of the assets equal those of the payment (Redington, 1952). Then shift all yields: the surplus stays at or above zero, because the bond mix has more convexity than the single payment.'), immBox, c4);
  const pW = panel({ title: 'Which investor should hold which bond?', badge: 'ext', span: 12 });
  const p5 = panel({ title: 'One-year return by duration for a rate view', span: 12 });
  const view = { dy: 0.5 };
  const c5 = chartBox();
  p5.body.append(h('p', { class: 'desc' }, 'Return over one year ≈ yield earned (carry) − modified duration × change in yield + ½ × convexity × change². Bonds are par bonds on the curve above. Choose your view of where yields will be in a year.'),
    h('div', { class: 'controls row' }, slider({ label: 'Change in yields over the year (percentage points)', min: -2, max: 2, step: 0.05, value: view.dy, fmt: (v) => spct(v / 100, 2), onInput: (v) => { view.dy = v; upd(); } })), c5);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el, p4.el, p5.el, pW.el),
    h('p', { class: 'desc' }, 'Theory: Macaulay (1938) duration; Hicks (1939) and Fisher and Weil (1971) on immunisation; Redington (1952); Nelson and Siegel (1987) yield curve. Implementation: Sumukha K Nayak.')));
  pts.forEach((p, i) => {
    const inp = h('input', { type: 'number', step: 0.01, value: (p[1] * 100).toFixed(2), style: { width: '78px' } });
    inp.addEventListener('change', () => { pts[i][1] = +inp.value / 100; upd(); });
    ptBox.append(h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, `${p[0] < 1 ? p[0] * 12 + 'M' : p[0] + 'Y'} yield %`)), inp));
  });
  pW.body.append(table({
    columns: [{ key: 'b', label: 'Bond' }, { key: 'risk', label: 'Main risks', cls: () => 'wrap' }, { key: 'who', label: 'Suits', cls: () => 'wrap' }, { key: 'why', label: 'Why', cls: () => 'wrap' }],
    rows: [
      { b: 'Treasury bills (91 to 364 days)', risk: 'Almost none; reinvestment risk', who: 'Treasuries managing cash, liquid funds, anyone parking money', why: 'Sovereign, very short duration, so price hardly moves when rates change.' },
      { b: 'Short G-secs (1 to 5 years)', risk: 'Low interest-rate risk', who: 'Banks (SLR holdings), conservative savers, short-term goals', why: 'Little credit risk and modest duration; counts towards banks\' statutory liquidity ratio.' },
      { b: '10-year G-sec', risk: 'Interest-rate risk (duration about 7)', who: 'Banks\' trading books, gilt funds, investors who expect yields to fall', why: 'The most traded Indian bond; the cleanest way to take a view on rates.' },
      { b: '30 to 40-year G-secs', risk: 'High duration and convexity', who: 'Life insurers and pension funds', why: 'Their promises run decades ahead, so long bonds match them (as in the immunisation panel).' },
      { b: 'State development loans (SDLs)', risk: 'Small spread over G-secs; slightly less liquid', who: 'Banks, insurers, target-maturity funds', why: 'Extra yield over G-secs with backing from the state and RBI\'s payment mechanism.' },
      { b: 'AAA PSU and corporate bonds', risk: 'Credit spread, liquidity', who: 'Mutual funds, provident funds, corporates with surplus cash', why: 'Higher yield than G-secs for a small default risk (see the Credit Risk module for PDs by grade).' },
      { b: 'AA and A corporate bonds', risk: 'Default and downgrade risk; thin trading', who: 'Credit funds, HNIs who can study the issuer and hold to maturity', why: 'Spreads pay for risk, but defaults like IL&FS (2018) show the loss when it goes wrong.' },
      { b: 'Floating rate bonds', risk: 'Little rate risk, some spread risk', who: 'Investors who expect rates to rise', why: 'The coupon resets with a benchmark, so duration stays near zero.' },
      { b: 'Inflation-indexed bonds', risk: 'Real-yield risk; poor liquidity in India', who: 'Savers who fear inflation, pension funds', why: 'Principal or coupon moves with inflation, protecting real value.' },
      { b: 'Tax-free PSU bonds (secondary market)', risk: 'Rate risk; liquidity', who: 'Investors in the highest tax slab', why: 'Interest is tax-free, so the after-tax yield can beat taxable bonds with higher headline yields.' },
    ], maxHeight: 520,
  }), h('p', { class: 'desc', style: { marginTop: '8px' } }, 'General education on bond types, not advice. Check the current rules on tax and eligibility before investing.'));
  const upd = debounce(() => {
    const cf = bondCF(B.face, B.cpn, B.T, B.freq);
    const m = measures(cf, B.y, B.freq);
    const dy = B.shock / 1e4;
    const exact = priceY(cf, B.y + dy, B.freq);
    const durA = m.P * (1 - m.mod * dy), convA = m.P * (1 - m.mod * dy + 0.5 * m.conv * dy * dy);
    k.update([
      { l: 'Price', v: rs(m.P), tone: 'acc', d: m.P > B.face ? 'premium: coupon above yield' : m.P < B.face ? 'discount: coupon below yield' : 'par' },
      { l: 'Macaulay duration', v: fmt(m.mac, 2) + ' y' },
      { l: 'Modified duration', v: fmt(m.mod, 2), d: '% price change per 1 point' },
      { l: 'Convexity', v: fmt(m.conv, 1) },
      { l: 'DV01 (per Rs 1 crore face)', v: rs(m.dv01 / B.face * 1e7), d: 'change for 1 basis point' },
      { l: `Price after ${B.shock > 0 ? '+' : ''}${B.shock} bp`, v: rs(exact), d: `duration only ${rs(durA)} · with convexity ${rs(convA)}` },
    ]);
    const ys = M.range(121, Math.max(0.001, B.y - 0.04), 0.08 / 120);
    draw(c1, [
      line(ys, ys.map((y) => priceY(cf, y, B.freq)), 'Exact price', C.c[0], { line: { width: 2.4, color: C.c[0] } }),
      line(ys, ys.map((y) => m.P * (1 - m.mod * (y - B.y))), 'Duration only (straight line)', C.c[1], { line: { dash: 'dash', width: 1.4, color: C.c[1] } }),
      line(ys, ys.map((y) => m.P * (1 - m.mod * (y - B.y) + 0.5 * m.conv * (y - B.y) ** 2)), 'Duration + convexity', C.c[2], { line: { dash: 'dot', width: 1.8, color: C.c[2] } }),
      { type: 'scatter', mode: 'markers', x: [B.y + dy], y: [exact], marker: { size: 10, color: C.accent }, name: 'After the shock', hovertemplate: 'yield %{x:.2%}<br>price %{y:.2f}<extra></extra>' },
    ], { xaxis: { tickformat: '.1%', title: { text: 'yield to maturity' } }, yaxis: { title: { text: 'price, Rs' } }, hovermode: 'x unified', shapes: [vline(B.y, C.faint)] });
    const pv = cf.map((x) => x.c / Math.pow(1 + B.y / B.freq, x.t * B.freq));
    draw(c2, [bars(cf.map((x) => x.t), pv, 'PV of cash flow', cf.map((_, i) => (i === cf.length - 1 ? C.c[1] : C.c[0])))],
      { xaxis: { title: { text: 'years' } }, yaxis: { title: { text: 'present value, Rs' } }, showlegend: false, shapes: [vline(m.mac, C.accent, 'dash', `D = ${fmt(m.mac, 2)}y`)] });
    // NS fit
    let bestFit = null;
    for (let tau = 0.2; tau <= 10; tau += 0.05) {
      const X = pts.map(([t]) => { const x = t / tau, f = (1 - Math.exp(-x)) / x; return [1, f, f - Math.exp(-x)]; });
      const XtX = [0, 1, 2].map((i) => [0, 1, 2].map((j) => X.reduce((s, r) => s + r[i] * r[j], 0)));
      const Xty = [0, 1, 2].map((i) => X.reduce((s, r, q) => s + r[i] * pts[q][1], 0));
      const b = M.solve(XtX, Xty);
      const sse = pts.reduce((s, [t, y]) => s + (ns(t, b[0], b[1], b[2], tau) - y) ** 2, 0);
      if (!bestFit || sse < bestFit.sse) bestFit = { b, tau, sse };
    }
    const tt = M.range(120, 0.1, 30 / 120);
    draw(c3, [line(tt, tt.map((t) => ns(t, ...bestFit.b, bestFit.tau)), 'Nelson–Siegel fit', C.c[0], { line: { width: 2.2, color: C.c[0] } }),
      { type: 'scatter', mode: 'markers', x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), marker: { size: 9, color: C.accent }, name: 'Input points' }],
    { xaxis: { title: { text: 'years to maturity' } }, yaxis: { tickformat: '.2%', title: { text: 'yield' } }, hovermode: 'x unified',
      annotations: [{ x: 1, xref: 'paper', xanchor: 'right', y: 0.05, yref: 'paper', showarrow: false, font: { size: 11, color: C.text2 }, text: `β0 ${pct(bestFit.b[0], 2)} · β1 ${spct(bestFit.b[1], 2)} · β2 ${spct(bestFit.b[2], 2)} · τ ${fmt(bestFit.tau, 2)} · RMSE ${fmt(Math.sqrt(bestFit.sse / pts.length) * 1e4, 1)} bp` }] });
    // immunisation with par bonds on the curve
    const yc = (t) => ns(t, ...bestFit.b, bestFit.tau);
    const yH = yc(imm.H), PVL = imm.L / Math.pow(1 + yH / 2, imm.H * 2);
    const bs = [imm.s, imm.l].map((T) => { const y = yc(T); const cf2 = bondCF(100, y, T, 2); return { cf: cf2, y, ...measures(cf2, y, 2) }; });
    const DL = imm.H;
    const DLmod = DL / (1 + yH / 2);
    const ok = bs[0].mod < DLmod && bs[1].mod > DLmod;
    const ws = (bs[1].mod - DLmod) / (bs[1].mod - bs[0].mod);
    const shifts = M.range(61, -0.03, 0.001);
    const surplus = shifts.map((s) => {
      const A = ws * PVL / bs[0].P * priceY(bs[0].cf, bs[0].y + s, 2) + (1 - ws) * PVL / bs[1].P * priceY(bs[1].cf, bs[1].y + s, 2);
      return A - imm.L / Math.pow(1 + (yH + s) / 2, imm.H * 2);
    });
    draw(c4, [line(shifts.map((s) => s * 1e4), surplus, 'Assets − liability', ok ? C.pos : C.neg, { fill: 'tozeroy', fillcolor: withAlpha(ok ? C.pos : C.neg, 0.12) })],
      { xaxis: { title: { text: 'parallel shift in yields, bp' } }, yaxis: { title: { text: 'surplus, Rs crore' } }, showlegend: false, shapes: [hline(0, C.faint, 'solid')],
        annotations: [{ x: 0.02, xref: 'paper', y: 0.98, yref: 'paper', xanchor: 'left', showarrow: false, font: { size: 11, color: C.text2 }, text: ok ? `${pct(ws, 0)} in ${imm.s}y bond, ${pct(1 - ws, 0)} in ${imm.l}y bond · cost Rs ${fmt(PVL, 1)} cr` : 'The payment date must lie between the two bonds\' durations' }] });
    // rate view: par bonds along curve
    const Ts = [0.25, 0.5, 1, 2, 3, 5, 7, 10, 15, 20, 30];
    const dyv = view.dy / 100;
    const rets = Ts.map((T) => { const y = yc(T); const cf3 = bondCF(100, y, T, 2); const mm = measures(cf3, y, 2); return { T, carry: y, price: -mm.mod * dyv + 0.5 * mm.conv * dyv * dyv, tot: y - mm.mod * dyv + 0.5 * mm.conv * dyv * dyv }; });
    draw(c5, [bars(Ts.map((t) => (t < 1 ? t * 12 + 'M' : t + 'Y')), rets.map((r) => r.carry), 'Carry (yield)', withAlpha(C.c[0], 0.7)),
      bars(Ts.map((t) => (t < 1 ? t * 12 + 'M' : t + 'Y')), rets.map((r) => r.price), 'Price change', withAlpha(C.c[1], 0.8)),
      line(Ts.map((t) => (t < 1 ? t * 12 + 'M' : t + 'Y')), rets.map((r) => r.tot), 'Total', C.accent, { mode: 'lines+markers', marker: { size: 7 } })],
    { barmode: 'relative', yaxis: { tickformat: '.0%', title: { text: 'one-year return' } }, hovermode: 'x unified', xaxis: { type: 'category', title: { text: 'maturity' } } });
  }, 60);
  upd();
}

// ------------------------------------------------------------------ 3. Market regime
async function regime(root) {
  const d = await load('market');
  const C = colors();
  const N = d.date.length, last = d.date[N - 1];
  const val = (n, i) => { const v = d.series[n]; for (let k = i; k >= 0 && k > i - 6; k--) if (v[k] != null) return v[k]; return null; };
  const back = (days) => Math.max(0, N - 1 - days);
  const names = Object.keys(d.series).filter((n) => n !== 'INDIA VIX');
  const live = names.filter((n) => d.series[n][N - 1] != null);
  const rows = live.map((n) => {
    const v = d.series[n];
    const r = (k) => val(n, N - 1) / val(n, back(k)) - 1;
    let peak = 0; for (let i = back(252); i < N; i++) if (v[i] != null) peak = Math.max(peak, v[i]);
    let s = 0, c = 0; for (let i = N - 200; i < N; i++) if (v[i] != null) { s += v[i]; c++; }
    const lr = []; for (let i = N - 60; i < N; i++) if (v[i] != null && v[i - 1] != null) lr.push(Math.log(v[i] / v[i - 1]));
    return { n: SHORT(n), full: n, m1: r(21), m3: r(63), m6: r(126), m12: r(252), dd: val(n, N - 1) / peak - 1, above200: val(n, N - 1) / (s / c) - 1, vol60: M.std(lr) * Math.sqrt(252) };
  });
  const vix = d.series['INDIA VIX'].filter((x) => x != null);
  const vNow = vix.at(-1), vPct = vix.filter((x) => x <= vNow).length / vix.length;
  const nifty = rows.find((r) => r.full === 'NIFTY 50');
  // stock–bond correlation, last 60 days
  const rr = (n, i) => { const a = val(n, i - 1), b = val(n, i); return a && b ? Math.log(b / a) : null; };
  const xa = [], xb = []; for (let i = N - 60; i < N; i++) { const a = rr('NIFTY 50', i), b = rr('NIFTY GS 10YR', i); if (a != null && b != null) { xa.push(a); xb.push(b); } }
  const sb = M.corr(xa, xb);
  const breadth = rows.filter((r) => r.full.startsWith('NIFTY') && r.full !== 'NIFTY GS 10YR' && r.above200 > 0).length / rows.filter((r) => r.full.startsWith('NIFTY') && r.full !== 'NIFTY GS 10YR').length;
  const signals = [
    { s: 'NIFTY 50 above its 200-day average', on: nifty.above200 > 0, val: spct(nifty.above200, 1) },
    { s: 'NIFTY 50 up over 12 months', on: nifty.m12 > 0, val: spct(nifty.m12, 1) },
    { s: 'India VIX below its long-run median', on: vPct < 0.5, val: `${fmt(vNow, 2)} (${pct(vPct, 0)} percentile)` },
    { s: 'More than half of sectors above 200-day average', on: breadth > 0.5, val: pct(breadth, 0) },
    { s: 'NIFTY 50 within 10% of its 1-year high', on: nifty.dd > -0.1, val: spct(nifty.dd, 1) },
  ];
  const score = signals.filter((s) => s.on).length;
  const label = score >= 4 ? 'Risk-on' : score >= 2 ? 'Mixed' : 'Risk-off';
  const k = kpis([
    { l: 'Regime (rules below)', v: label, tone: score >= 4 ? 'pos' : score >= 2 ? 'acc' : 'neg', d: `${score} of 5 signals positive · data to ${last}` },
    { l: 'NIFTY 50, 12 months', v: spct(nifty.m12, 1), tone: nifty.m12 >= 0 ? 'pos' : 'neg' },
    { l: 'India VIX', v: fmt(vNow, 2), d: `${pct(vPct, 0)} percentile since 2015` },
    { l: 'Sector breadth', v: pct(breadth, 0), d: 'above 200-day average' },
    { l: 'Stock–bond correlation (60d)', v: fmt(sb, 2), d: sb < 0 ? 'bonds are hedging equities' : 'bonds are not hedging now' },
  ]);
  const p1 = panel({ title: 'Signals', badge: 'live', span: 5 });
  p1.body.append(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('tbody', {}, ...signals.map((s) => h('tr', {}, h('td', {}, h('span', { class: `chip ${s.on ? 'pos' : 'neg'}` }, s.on ? 'Yes' : 'No')), h('td', { class: 'wrap' }, s.s), h('td', { class: 'n' }, s.val)))))),
    h('p', { class: 'desc', style: { marginTop: '8px' } }, 'Simple trend and volatility rules, shown openly so you can judge them. Trend following on 200-day averages: Faber (2007); time-series momentum: Moskowitz, Ooi and Pedersen (2012). Implementation: Sumukha K Nayak. A description of the market, not a forecast.'));
  const p2 = panel({ title: 'Macro snapshot', sub: 'figures as of December 2026, not live', badge: 'real', span: 7 });
  p2.body.append(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('tbody', {}, ...[
    ['RBI repo rate', '6.00% (Dec 2026, +50 bp; 5.25% before October)'], ['India CPI inflation', '6.17% (Nov 2026); food 9.04%'], ['India real GDP growth', '7.9% (Q2 FY27)'],
    ['India 10-year G-sec', '7.39% (29 Oct 2026)'], ['USD/INR', 'about 92.3 to 92.4 (17 Dec 2026)'], ['Brent crude', 'about $87 to 88 (17 Dec 2026); near $120 in March'],
    ['US Fed funds', '4.00 to 4.25% (9 Dec 2026, +25 bp)'], ['Foreign investors in Indian equity', 'about Rs 1.21 lakh crore sold in 2026; buying in December'],
  ].map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', { class: 'wrap' }, b)))))),
  read('Rates are rising in India and the US because the oil shock pushed inflation up. For bonds that favours short duration until inflation turns; for equities it raises the discount rate. Gold has tended to do well when real rates are uncertain and the rupee weakens.'));
  const p3 = panel({ title: 'Momentum and trend by series', badge: 'live', span: 12, actions: [button('CSV', () => downloadCSV('regime_momentum.csv', rows), 'sm')] });
  const c3 = chartBox('tall'); p3.body.append(c3);
  const p4 = panel({ title: 'India VIX since 2015', badge: 'live', span: 6 });
  const c4 = chartBox(); p4.body.append(c4);
  const p5 = panel({ title: 'NIFTY 50 and its 200-day average', badge: 'live', span: 6 });
  const c5 = chartBox(); p5.body.append(c5);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p1.el, p2.el, p3.el, p4.el, p5.el)));
  const cols = [['m1', '1M'], ['m3', '3M'], ['m6', '6M'], ['m12', '12M'], ['dd', 'From 1Y high'], ['above200', 'vs 200d avg']];
  const srt = rows.slice().sort((a, b) => b.m12 - a.m12);
  const z = srt.map((r) => cols.map(([c]) => r[c]));
  const lim = Math.max(...z.flat().map(Math.abs));
  draw(c3, [{ type: 'heatmap', x: cols.map((c) => c[1]), y: srt.map((r) => r.n), z, zmid: 0, zmin: -lim, zmax: lim, colorscale: [[0, '#eb6263'], [0.5, C.panel2 || '#383838'], [1, '#00a888']], showscale: false,
    text: z.map((r) => r.map((v) => spct(v, 1))), texttemplate: '%{text}', textfont: { size: 10.5, color: C.text }, hovertemplate: '%{y} · %{x}: %{text}<extra></extra>' }],
  { yaxis: { autorange: 'reversed' }, margin: { l: 110 }, xaxis: { side: 'top' } });
  const vd = d.date.filter((_, i) => d.series['INDIA VIX'][i] != null), vv = d.series['INDIA VIX'].filter((x) => x != null);
  draw(c4, [line(vd, vv, 'India VIX', C.c[4], { line: { width: 1.2, color: C.c[4] } })], { xaxis: { type: 'date' }, yaxis: { title: { text: 'index' } }, showlegend: false, shapes: [hline(M.quantile(vv, 0.5), C.faint), hline(vNow, C.accent, 'dash')] });
  const nv = d.series['NIFTY 50'], ma = nv.map((_, i) => { if (i < 200) return null; let s = 0, c = 0; for (let j = i - 199; j <= i; j++) if (nv[j] != null) { s += nv[j]; c++; } return s / c; });
  draw(c5, [line(d.date, nv, 'NIFTY 50', C.c[0], { line: { width: 1.3, color: C.c[0] }, connectgaps: true }), line(d.date, ma, '200-day average', C.accent, { line: { width: 1.4, color: C.accent } })],
    { xaxis: { type: 'date', range: [d.date[Math.max(0, N - 760)], last] }, yaxis: { title: { text: 'index' }, range: (() => { const w = nv.slice(N - 760).filter((x) => x != null); return [Math.min(...w) * 0.97, Math.max(...w) * 1.02]; })() }, hovermode: 'x unified' });
}

// ------------------------------------------------------------------ 4. Investor planner
const QUESTIONS = [
  { k: 'age', q: 'Age', o: [['22', 'Under 30', 4], ['35', '30 to 45', 3], ['50', '45 to 60', 2], ['65', 'Over 60', 0]] },
  { k: 'hor', q: 'When will you need most of this money?', o: [['1', 'Within 2 years', 0], ['4', '2 to 5 years', 1], ['8', '5 to 10 years', 3], ['15', 'More than 10 years', 4]] },
  { k: 'inc', q: 'How steady is your income?', o: [['n', 'No regular income', 0], ['v', 'Varies a lot', 1], ['s', 'Steady salary', 3], ['g', 'Steady and growing, with savings', 4]] },
  { k: 'loss', q: 'The largest fall you could sit through without selling', o: [['5', '5%', 0], ['15', '15%', 1], ['25', '25%', 3], ['40', '40% or more', 4]] },
  { k: 'know', q: 'Experience with markets', o: [['0', 'None', 0], ['1', 'Fixed deposits and some mutual funds', 1], ['2', 'Several years of equity investing', 3], ['3', 'Professional', 4]] },
  { k: 'tax', q: 'Income tax slab', o: [['0', 'No tax', 0], ['20', 'Middle slab', 0], ['30', 'Highest slab', 0]] },
];
const PROFILES = [
  { nm: 'Conservative', max: 5, w: { 'NIFTY 50': 0.15, 'S&P 500 (INR)': 0.0, 'NIFTY MIDCAP 100': 0, 'NIFTY GS 10YR': 0.7, 'GOLD (GOLDBEES)': 0.15 } },
  { nm: 'Moderately conservative', max: 9, w: { 'NIFTY 50': 0.3, 'S&P 500 (INR)': 0.05, 'NIFTY MIDCAP 100': 0, 'NIFTY GS 10YR': 0.5, 'GOLD (GOLDBEES)': 0.15 } },
  { nm: 'Balanced', max: 13, w: { 'NIFTY 50': 0.4, 'S&P 500 (INR)': 0.1, 'NIFTY MIDCAP 100': 0.05, 'NIFTY GS 10YR': 0.33, 'GOLD (GOLDBEES)': 0.12 } },
  { nm: 'Growth', max: 17, w: { 'NIFTY 50': 0.5, 'S&P 500 (INR)': 0.12, 'NIFTY MIDCAP 100': 0.1, 'NIFTY GS 10YR': 0.18, 'GOLD (GOLDBEES)': 0.1 } },
  { nm: 'Aggressive', max: 99, w: { 'NIFTY 50': 0.55, 'S&P 500 (INR)': 0.15, 'NIFTY MIDCAP 100': 0.15, 'NIFTY GS 10YR': 0.07, 'GOLD (GOLDBEES)': 0.08 } },
];
async function planner(root) {
  const d = await load('market');
  const C = colors();
  const ans = { age: '22', hor: '8', inc: 's', loss: '25', know: '1', tax: '30' };
  const st = { amount: 10, sip: 0.25 };
  const qBox = h('div', { class: 'controls row' });
  QUESTIONS.forEach((q) => qBox.append(select({ label: q.q, options: q.o.map((o) => [o[0], o[1]]), value: ans[q.k], onChange: (v) => { ans[q.k] = v; upd(); } })));
  const k = kpis([]);
  const p0 = panel({ title: 'Your situation', badge: 'live', span: 12 });
  qBox.append(numInput({ label: 'Lump sum', suffix: 'Rs lakh', value: st.amount, onChange: (v) => { st.amount = v; upd(); } }));
  p0.body.append(h('p', { class: 'desc', html: 'Answer six questions. The score maps to one of five model allocations across Indian large caps, mid caps, US equity (in rupees), long government bonds and gold. Each allocation is then tested on real data since 2015 with monthly rebalancing, so you see the falls it actually suffered. <b>Educational, not investment advice.</b>' }), qBox);
  const p1 = panel({ title: 'Model allocation', badge: 'ext', span: 4 });
  const c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'All five profiles on real data, 2015–2026', badge: 'live', span: 8 });
  const c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'Drawdown of your profile', sub: 'fall from the previous peak', badge: 'live', span: 6 });
  const c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Inside the equity part: sectors by trend and risk', badge: 'live', span: 6 });
  const c4 = chartBox(); p4.body.append(c4);
  const p5 = panel({ title: 'What this means for you', span: 12 });
  const rd = h('div'); p5.body.append(rd);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el, p4.el, p5.el),
    h('p', { class: 'desc' }, 'Ideas used: life-cycle investing and human capital (Bodie, Merton and Samuelson, 1992); risk tolerance questionnaires (Grable and Lytton, 1999); low-volatility anomaly (Baker, Bradley and Wurgler, 2011); momentum (Jegadeesh and Titman, 1993). Implementation: Sumukha K Nayak.')));
  // backtest data: Midcap ends May 2026, so its weight moves to NIFTY 50 after that date
  const assets = ['NIFTY 50', 'S&P 500 (INR)', 'NIFTY MIDCAP 100', 'NIFTY GS 10YR', 'GOLD (GOLDBEES)'];
  const mret = (() => {
    const idx = []; for (let i = 0; i < d.date.length; i++) { const nx = d.date[i + 1]; if (!nx || nx.slice(0, 7) !== d.date[i].slice(0, 7)) idx.push(i); }
    const lv = (n, i) => { const v = d.series[n]; for (let k2 = i; k2 > i - 6 && k2 >= 0; k2--) if (v[k2] != null) return v[k2]; return null; };
    const out = { dates: [], R: {} }; assets.forEach((a) => { out.R[a] = []; });
    for (let j = 1; j < idx.length; j++) {
      out.dates.push(d.date[idx[j]].slice(0, 7));
      assets.forEach((a) => { const x = lv(a, idx[j - 1]), y = lv(a, idx[j]); out.R[a].push(x && y ? y / x - 1 : null); });
    }
    return out;
  })();
  const series = (w) => mret.dates.map((_, t) => {
    let s = 0, tw = 0, mid = 0;
    for (const a of assets) { const r = mret.R[a][t]; if (r == null) { if (a === 'NIFTY MIDCAP 100') mid += w[a] || 0; continue; } s += (w[a] || 0) * r; tw += w[a] || 0; }
    return s + mid * (mret.R['NIFTY 50'][t] || 0);
  });
  const prof = PROFILES.map((p) => ({ ...p, perf: perf(series(p.w)), ser: series(p.w) }));
  function upd() {
    const score = QUESTIONS.reduce((s, q) => s + (q.o.find((o) => o[0] === ans[q.k])?.[2] || 0), 0);
    let pi = PROFILES.findIndex((p) => score <= p.max);
    const hor = +ans.hor;
    if (hor <= 2) pi = 0; // short horizon overrides the score
    if (hor <= 5) pi = Math.min(pi, 1);
    const P = prof[pi];
    const lossTol = +ans.loss / 100;
    // worst calendar year and worst 12 months
    let worst12 = 0; for (let t = 12; t <= P.ser.length; t++) { const r = P.ser.slice(t - 12, t).reduce((v, x) => v * (1 + x), 1) - 1; worst12 = Math.min(worst12, r); }
    const lossOK = -P.perf.mdd <= lossTol + 0.02;
    k.update([
      { l: 'Risk score', v: `${score} / 20`, d: hor <= 5 ? 'capped by short horizon' : '' },
      { l: 'Profile', v: P.nm, tone: 'acc' },
      { l: 'CAGR since 2015', v: pct(P.perf.cagr, 1), d: `Rs ${fmt(st.amount * Math.pow(1 + P.perf.cagr, 5), 1)} lakh after 5 years at this rate` },
      { l: 'Volatility', v: pct(P.perf.vol, 1) },
      { l: 'Worst fall (peak to trough)', v: pct(P.perf.mdd, 1), tone: lossOK ? 'pos' : 'neg', d: `you said ${pct(lossTol, 0)}` },
      { l: 'Worst 12 months', v: pct(worst12, 1), tone: 'neg' },
    ]);
    const labels = { 'NIFTY 50': 'Indian large caps (NIFTY 50)', 'S&P 500 (INR)': 'US equity (S&P 500 in Rs)', 'NIFTY MIDCAP 100': 'Indian mid caps', 'NIFTY GS 10YR': 'Government bonds (10Y)', 'GOLD (GOLDBEES)': 'Gold' };
    const ws = assets.filter((a) => P.w[a] > 0);
    draw(c1, [{ type: 'pie', hole: 0.55, labels: ws.map((a) => labels[a]), values: ws.map((a) => P.w[a]), marker: { colors: ws.map((a) => C.c[assets.indexOf(a)]), line: { color: C.panel, width: 2 } }, textinfo: 'percent', sort: false, hovertemplate: '%{label}: %{percent}<extra></extra>' }],
      { showlegend: true, legend: { orientation: 'h', y: -0.1 }, annotations: [{ text: P.nm, showarrow: false, font: { size: 12, color: C.text } }] });
    draw(c2, prof.map((p, i) => line(['2015-01', ...mret.dates], p.perf.path.map((x) => x * 100), `${p.nm} (${pct(p.perf.cagr, 1)} a year, worst fall ${pct(p.perf.mdd, 0)})`, i === pi ? C.accent : C.c[i], { line: { width: i === pi ? 2.6 : 1.2, color: i === pi ? C.accent : withAlpha(C.c[i], 0.7) } })),
      { xaxis: { type: 'category', nticks: 12 }, yaxis: { type: 'log', title: { text: 'value of Rs 100 (log scale)' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
    let pk = 1, v = 1; const dd = P.ser.map((x) => { v *= 1 + x; pk = Math.max(pk, v); return v / pk - 1; });
    draw(c3, [line(mret.dates, dd, 'Drawdown', C.neg, { fill: 'tozeroy', fillcolor: withAlpha(C.neg, 0.15) })],
      { xaxis: { type: 'category', nticks: 10 }, yaxis: { tickformat: '.0%' }, showlegend: false, shapes: [hline(-lossTol, C.accent, 'dash')],
        annotations: [{ x: 1, xref: 'paper', xanchor: 'right', y: -lossTol, text: 'your limit', showarrow: false, yanchor: 'top', font: { size: 10.5, color: C.accent } }] });
    // sectors: 12-month momentum vs 1-year volatility
    const N = d.date.length;
    const secs = Object.keys(d.series).filter((n) => n.startsWith('NIFTY') && !['NIFTY 50', 'NIFTY GS 10YR', 'NIFTY MIDCAP 100', 'NIFTY SMLCAP 100', 'NIFTY MEDIA'].includes(n));
    const pts = secs.map((n) => {
      const v2 = d.series[n]; const lr = []; for (let i = N - 252; i < N; i++) if (v2[i] != null && v2[i - 1] != null) lr.push(Math.log(v2[i] / v2[i - 1]));
      return { n: SHORT(n), mom: v2[N - 1] / v2[N - 253] - 1, vol: M.std(lr) * Math.sqrt(252) };
    });
    const mm = M.mean(pts.map((p) => p.mom)), mvv = M.mean(pts.map((p) => p.vol));
    draw(c4, [{ type: 'scatter', mode: 'markers+text', x: pts.map((p) => p.vol), y: pts.map((p) => p.mom), text: pts.map((p) => p.n), textposition: 'top center', textfont: { size: 10, color: C.text2 },
      marker: { size: 11, color: pts.map((p) => (p.mom > mm && p.vol < mvv ? C.pos : p.mom < mm && p.vol > mvv ? C.neg : C.c[0])), line: { width: 1.5, color: C.panel } }, hovertemplate: '%{text}<br>12M return %{y:.1%}<br>volatility %{x:.1%}<extra></extra>' }],
    { xaxis: { tickformat: '.0%', title: { text: 'volatility, last 12 months' } }, yaxis: { tickformat: '.0%', title: { text: 'return, last 12 months' } }, showlegend: false, shapes: [vline(mvv, C.faint), hline(mm, C.faint)] });
    const good = pts.filter((p) => p.mom > mm && p.vol < mvv).map((p) => p.n), bad = pts.filter((p) => p.mom < mm && p.vol > mvv).map((p) => p.n);
    rd.innerHTML = '';
    rd.append(read(
      `<b>Profile: ${P.nm}.</b> Since 2015 this mix grew ${pct(P.perf.cagr, 1)} a year, with a worst fall of ${pct(-P.perf.mdd, 0)}. You said you could accept ${pct(lossTol, 0)}. ${lossOK ? 'That fits.' : 'The real fall was larger than your limit: choose a more conservative profile or be ready to hold through it.'}`,
      hor <= 5 ? 'Your horizon is short, so most of the money sits in bonds and gold: equity can lose a third of its value in a year and may not recover in time.' : 'A long horizon lets equity do the heavy lifting. Bonds and gold are there to cut the falls, not to add return.',
      ans.tax === '30' ? 'In the highest tax slab, debt mutual fund gains are taxed at your slab rate (since April 2023), so compare after-tax yields; tax-free bonds and longer holding of equity can help.' : 'In a lower slab, the tax gap between bond options is smaller, so pick bonds on safety and duration.',
      `<b>Within equity</b>, prefer broad index funds first. If you want to tilt towards sectors, the chart shows which ones combined above-average return with below-average risk over the last 12 months (green): ${good.join(', ') || 'none at present'}. Red is the opposite: ${bad.join(', ') || 'none'}. Past momentum is weak evidence; keep tilts small.`,
      'Gold has often risen when Indian equity fell and the rupee weakened, which is why every profile holds some. It pays no income, so it is a hedge, not a growth asset.',
    ));
  }
  upd();
}

// ------------------------------------------------------------------ Loans and EMI
const emiOf = (P, r, n) => (n <= 0 ? P : r === 0 ? P / n : (P * r * (1 + r) ** n) / ((1 + r) ** n - 1));
// Month-by-month schedule with optional extra payments and one rate change.
function amort(P, rate, n, o = {}) {
  let r = rate / 12, E = emiOf(P, r, n), b = P, m = 0, ti = 0, tp = 0;
  const bal = [P], yr = [], rows = [];
  while (b > 0.5 && m < 720) {
    m++;
    if (o.newRate != null && m === o.at) {
      r = o.newRate / 12;
      if (o.keep === 'emi') E = emiOf(b, r, n - m + 1);
      else if (b * r >= E) E = emiOf(b, r, Math.max(1, n - m + 1)); // a rise so large the old EMI no longer covers interest
    }
    const it = b * r, pr = Math.min(b, E - it);
    b -= pr;
    let ex = 0;
    if (o.pre && b > 0) { const x = Math.min(b, o.pre); ex += x; b -= x; }
    if (o.lumpAmt && m === o.lumpAt && b > 0) { const x = Math.min(b, o.lumpAmt); ex += x; b -= x; }
    ti += it; tp += it + pr + ex;
    const y = Math.ceil(m / 12) - 1; yr[y] = yr[y] || { p: 0, i: 0 }; yr[y].p += pr + ex; yr[y].i += it;
    bal.push(Math.max(0, b)); rows.push({ month: m, emi: +(it + pr).toFixed(2), interest: +it.toFixed(2), principal: +pr.toFixed(2), extra: +ex.toFixed(2), balance: +Math.max(0, b).toFixed(2) });
  }
  return { E0: emiOf(P, rate / 12, n), E, months: m, interest: ti, paid: tp, bal, yr, rows };
}

async function loans(root) {
  const c = colors();
  const L = { P: 5000000, rate: 8.5, yrs: 20, pre: 0, lumpAmt: 0, lumpAt: 12, dr: 0, keep: 'tenure', ...(getMe().loan || {}) };
  const out = h('div', { class: 'grid' });
  const save = (patch) => { Object.assign(L, patch); setMe({ loan: { ...L } }); paint(); };
  const ctl = h('div', { class: 'plab-goal' },
    numInput({ label: 'Loan amount', value: L.P, suffix: 'Rs', onChange: (v) => save({ P: Math.max(10000, v) }) }),
    numInput({ label: 'Interest rate', value: L.rate, suffix: '% a year', onChange: (v) => save({ rate: Math.min(30, Math.max(0, v)) }) }),
    numInput({ label: 'Tenure', value: L.yrs, step: 1, suffix: 'years', onChange: (v) => save({ yrs: Math.min(40, Math.max(1, Math.round(v))) }) }),
    numInput({ label: 'Extra payment every month', value: L.pre, suffix: 'Rs', onChange: (v) => save({ pre: Math.max(0, v) }) }),
    numInput({ label: 'One-time prepayment', value: L.lumpAmt, suffix: 'Rs', onChange: (v) => save({ lumpAmt: Math.max(0, v) }) }),
    numInput({ label: 'Paid in month number', value: L.lumpAt, step: 1, onChange: (v) => save({ lumpAt: Math.max(1, Math.round(v)) }) }),
    numInput({ label: 'Rate change from next month', value: L.dr, step: 0.25, suffix: '% points', onChange: (v) => save({ dr: Math.max(-10, Math.min(10, v)) }) }),
    seg({ label: 'If the rate changes', options: [['tenure', 'Keep EMI, change tenure'], ['emi', 'Keep tenure, change EMI']], value: L.keep, onChange: (v) => save({ keep: v }) }));
  root.append(h('div', { class: 'stack' }, ctl, out));
  function paint() {
    out.innerHTML = '';
    const n = L.yrs * 12, r = L.rate / 100;
    const base = amort(L.P, r, n);
    const S = amort(L.P, r, n, { pre: L.pre, lumpAmt: L.lumpAmt, lumpAt: L.lumpAt, newRate: L.dr ? r + L.dr / 100 : null, at: 2, keep: L.keep });
    const changed = !!(L.pre || L.lumpAmt || L.dr);
    const ym = (m) => `${Math.floor(m / 12)} y ${m % 12} m`;
    const k = kpis([
      { l: 'EMI', v: rs(base.E0), d: `${n} months at ${L.rate}% a year` },
      { l: 'Total interest', v: rs(base.interest), d: `${pct(base.interest / L.P, 0)} of the amount borrowed` },
      { l: 'Total paid', v: rs(base.paid), d: 'principal plus interest' },
      ...(changed ? [
        { l: 'Loan ends after', v: ym(S.months), d: S.months < base.months ? `${base.months - S.months} months sooner` : S.months > base.months ? `${S.months - base.months} months later` : 'same tenure' },
        { l: 'Interest saved', v: rs(base.interest - S.interest), d: L.dr && L.keep === 'emi' ? `new EMI ${rs(S.E)}` : `${rs(S.interest)} interest in all`, tone: base.interest >= S.interest ? 'pos' : 'neg' },
      ] : [{ l: 'Interest in the first year', v: rs(base.yr[0].i), d: `${pct(base.yr[0].i / (base.yr[0].i + base.yr[0].p), 0)} of the first year's payments` }]),
    ]);
    const p1 = panel({ title: 'Amount still owed', span: 6 }), c1 = chartBox(); p1.body.append(c1);
    const p2 = panel({ title: changed ? 'Each year: principal and interest, with your changes' : 'Each year: principal and interest', span: 6, actions: [button('Schedule (CSV)', () => downloadCSV('finzoid-loan-schedule.csv', S.rows), 'sm')] }), c2 = chartBox(); p2.body.append(c2);
    out.append(h('div', { class: 's12' }, k), p1.el, p2.el, h('div', { class: 's12' }, read(
      'EMI = P × r × (1 + r)<sup>n</sup> ÷ ((1 + r)<sup>n</sup> − 1), where P is the amount borrowed, r the monthly rate (the yearly rate divided by 12) and n the number of months. Each month the interest is charged on the amount still owed, and the rest of the EMI repays principal, so early EMIs are mostly interest.',
      'Most floating-rate home loans in India are linked to an external benchmark such as the RBI repo rate, so a repo cut or rise reaches the loan rate at the next reset. Lenders usually keep the EMI and change the tenure unless you ask otherwise. RBI rules do not allow prepayment charges on floating-rate loans taken by individuals for non-business use. Processing fees, insurance and tax benefits are not included.')));
    const xs = (a) => a.map((_, i) => +(i / 12).toFixed(3));
    draw(c1, [line(xs(base.bal), base.bal, 'As planned', changed ? c.muted : c.accent, changed ? { line: { width: 1.6, dash: 'dot', color: c.muted } } : { fill: 'tozeroy', fillcolor: 'rgba(255,140,40,0.08)' }), ...(changed ? [line(xs(S.bal), S.bal, 'With your changes', c.accent)] : [])],
      { xaxis: { title: { text: 'Years from now' } }, yaxis: { title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
    const Y = (changed ? S : base).yr, yl = Y.map((_, i) => i + 1);
    draw(c2, [bars(yl, Y.map((v) => v.p), 'Principal', c.c[0]), bars(yl, Y.map((v) => v.i), 'Interest', c.neg)],
      { barmode: 'stack', xaxis: { title: { text: 'Year' } }, yaxis: { title: { text: 'Rs' } }, legend: { orientation: 'h', y: -0.2 } });
  }
  paint();
}
