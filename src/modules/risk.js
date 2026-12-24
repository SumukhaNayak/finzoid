// Market Risk Desk: VaR/ES backtesting, correlation regimes, portfolio stress and an options lab, on NSE data.
import { h, panel, chartBox, kpis, slider, seg, select, check, button, table, read, debounce, downloadCSV, numInput } from '../lib/ui.js';
import { draw, colors, line, thin, dots, bars, vline, hline, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import * as M from '../lib/math.js';
import { fmt, pct, pval, rs, int } from '../lib/format.js';

export const meta = {
  title: 'Market Risk Desk',
  sub: 'Value at risk, expected shortfall and stress testing on 18 NSE and global series, 2015–2026.',
  tabs: [['var', 'VaR backtest'], ['corr', 'Correlation regimes'], ['stress', 'Portfolio stress'], ['options', 'Options & Greeks']],
};

export async function render(root, tab) {
  return { var: varTab, corr, stress, options }[tab](root);
}

async function market() {
  const d = await load('market');
  const names = Object.keys(d.series).filter((n) => n !== 'INDIA VIX');
  return { d, names };
}

function returns(d, name) {
  const v = d.series[name];
  const out = { date: [], r: [] };
  for (let i = 1; i < v.length; i++) {
    if (v[i] == null || v[i - 1] == null || v[i] === v[i - 1] && v[i - 1] === v[i - 2]) continue;
    out.date.push(d.date[i]); out.r.push(Math.log(v[i] / v[i - 1]));
  }
  return out;
}

// t-distribution quantile via Cornish–Fisher style approximation (Hill 1970), adequate for df >= 3.
function tInv(p, df) {
  const z = M.normInv(p);
  const g1 = (z ** 3 + z) / 4, g2 = (5 * z ** 5 + 16 * z ** 3 + 3 * z) / 96, g3 = (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / 384;
  return z + g1 / df + g2 / df ** 2 + g3 / df ** 3;
}

// Forecast 1-day VaR and ES (positive numbers, as losses in log return) for each day from information up to the previous day.
function varSeries(r, method, alpha, opt) {
  const n = r.length, VaR = new Array(n).fill(NaN), ES = new Array(n).fill(NaN);
  const W = opt.window, lam = opt.lambda;
  let v = M.variance(r.slice(0, Math.min(60, n)));
  const sig = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) { sig[i] = Math.sqrt(v); v = lam * v + (1 - lam) * r[i] * r[i]; }
  const zq = M.normInv(alpha);
  for (let i = W; i < n; i++) {
    if (method === 'hs') {
      const s = Float64Array.from(r.slice(i - W, i)).sort();
      const q = M.sortedQuantile(s, alpha);
      VaR[i] = -q; let e = 0, c = 0; for (const x of s) if (x <= q) { e += x; c++; } ES[i] = -e / c;
    } else if (method === 'normal') {
      VaR[i] = -zq * sig[i]; ES[i] = sig[i] * M.normPdf(zq) / alpha;
    } else if (method === 't') {
      const df = opt.df, sc = Math.sqrt((df - 2) / df);
      const tq = tInv(alpha, df);
      VaR[i] = -tq * sig[i] * sc;
      // ES of a standardised t
      const pdfT = (x) => M.gamma((df + 1) / 2) / (Math.sqrt(df * Math.PI) * M.gamma(df / 2)) * (1 + x * x / df) ** (-(df + 1) / 2);
      ES[i] = sig[i] * sc * pdfT(tq) / alpha * (df + tq * tq) / (df - 1);
    } else { // filtered historical simulation
      const z = []; for (let j = i - W; j < i; j++) z.push(r[j] / sig[j]);
      const s = Float64Array.from(z).sort();
      const q = M.sortedQuantile(s, alpha);
      VaR[i] = -q * sig[i]; let e = 0, c = 0; for (const x of s) if (x <= q) { e += x; c++; } ES[i] = -e / c * sig[i];
    }
  }
  return { VaR, ES };
}

function kupiec(x, T, a) {
  const p = x / T;
  if (x === 0) return { LR: -2 * T * Math.log(1 - a), p: M.chi2Sf(-2 * T * Math.log(1 - a), 1) };
  const lr = -2 * ((T - x) * Math.log(1 - a) + x * Math.log(a) - (T - x) * Math.log(1 - p) - x * Math.log(p));
  return { LR: lr, p: M.chi2Sf(lr, 1) };
}
function christoffersen(hits) {
  let n00 = 0, n01 = 0, n10 = 0, n11 = 0;
  for (let i = 1; i < hits.length; i++) { const a = hits[i - 1], b = hits[i]; if (!a && !b) n00++; else if (!a && b) n01++; else if (a && !b) n10++; else n11++; }
  const p01 = n01 / (n00 + n01 || 1), p11 = n11 / (n10 + n11 || 1), p = (n01 + n11) / (n00 + n01 + n10 + n11);
  const ll = (q, a, b) => (a ? a * Math.log(1 - q || 1e-300) : 0) + (b ? b * Math.log(q || 1e-300) : 0);
  const lr = -2 * (ll(p, n00 + n10, n01 + n11) - ll(p01, n00, n01) - ll(p11, n10, n11));
  return { LR: Math.max(lr, 0), p: M.chi2Sf(Math.max(lr, 0), 1), n11 };
}

function backtest(r, VaR, ES, alpha) {
  const idx = []; for (let i = 0; i < r.length; i++) if (isFinite(VaR[i])) idx.push(i);
  const hits = idx.map((i) => (r[i] < -VaR[i] ? 1 : 0));
  const x = M.sum(hits), T = idx.length;
  const k = kupiec(x, T, alpha), c = christoffersen(hits);
  // Acerbi–Szekely Z2 (expected 0; negative means ES too small)
  let z2 = 0; idx.forEach((i, j) => { if (hits[j]) z2 += (-r[i]) / (T * alpha * ES[i]); });
  z2 = 1 - z2;
  // Basel traffic light, last 250 days, 99% VaR rule (scaled for other alphas)
  const last = hits.slice(-250); const xl = M.sum(last);
  const yellow = Math.round(250 * alpha * 2), red = Math.round(250 * alpha * 4);
  const zone = alpha === 0.01 ? (xl <= 4 ? 'Green' : xl <= 9 ? 'Yellow' : 'Red') : (xl <= yellow ? 'Green' : xl < red ? 'Yellow' : 'Red');
  return { idx, hits, x, T, rate: x / T, kupiec: k, chris: c, z2, last250: xl, zone, avgVaR: M.mean(idx.map((i) => VaR[i])), avgES: M.mean(idx.map((i) => ES[i])) };
}

const METHODS = [['hs', 'Historical simulation'], ['normal', 'Normal, EWMA vol'], ['t', 'Student-t, EWMA vol'], ['fhs', 'Filtered HS (EWMA)']];

// ------------------------------------------------------------------ 1. VaR backtest
async function varTab(root) {
  const { d, names } = await market();
  const C = colors();
  const st = { name: 'NIFTY 50', method: 'fhs', alpha: 0.01, window: 500, lambda: 0.94, df: 5, pos: 100 };
  const k = kpis([]);
  const ctrl = h('div', { class: 'controls row' },
    select({ label: 'Series', options: names, value: st.name, onChange: (v) => { st.name = v; upd(); } }),
    select({ label: 'Method', options: METHODS, value: st.method, onChange: (v) => { st.method = v; upd(); } }),
    seg({ label: 'VaR level', options: [[0.05, '95%'], [0.025, '97.5%'], [0.01, '99%']], value: st.alpha, onChange: (v) => { st.alpha = +v; upd(); } }),
    slider({ label: 'Look-back window (days)', min: 100, max: 1000, step: 50, value: st.window, onInput: (v) => { st.window = v; upd(); } }),
    slider({ label: 'EWMA decay λ', min: 0.85, max: 0.995, step: 0.005, value: st.lambda, fmt: (v) => v.toFixed(3), onInput: (v) => { st.lambda = v; upd(); } }),
    slider({ label: 'Student-t degrees of freedom', min: 3, max: 30, value: st.df, onInput: (v) => { st.df = v; upd(); } }),
    numInput({ label: 'Position', suffix: 'Rs crore', value: st.pos, onChange: (v) => { st.pos = v; upd(); } }));
  const p0 = panel({ title: 'One-day VaR and ES, backtested', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Each day\'s VaR is forecast with data up to the previous close, then compared with the actual return. <b>Kupiec</b> tests whether the share of breaches equals the VaR level. <b>Christoffersen</b> tests whether breaches cluster. The <b>Basel traffic light</b> counts breaches of 99% VaR in the last 250 days (green 0–4, yellow 5–9, red 10+). <b>Acerbi–Szekely Z2</b> backtests ES: about 0 is good, below −0.7 is a warning.' }), ctrl);
  const p1 = panel({ title: 'Returns against forecast VaR', sub: 'breaches marked', badge: 'live', span: 12 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Breaches in the last 250 days, rolling', badge: 'live', span: 6 });
  const c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'All four methods on this series', badge: 'live', span: 6, actions: [button('CSV', () => downloadCSV(`var_backtest_${st.name}.csv`, lastCmp), 'sm')] });
  const tb = h('div'); p3.body.append(tb, h('p', { class: 'desc', style: { marginTop: '8px' } }, 'Theory: Kupiec (1995), Christoffersen (1998), Basel Committee (1996), Acerbi and Szekely (2014), Barone-Adesi et al. (1999) for filtered historical simulation, RiskMetrics (1996) for EWMA. Implementation: Sumukha K Nayak.'));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));
  let lastCmp = [];
  const upd = debounce(() => {
    const R = returns(d, st.name);
    const { VaR, ES } = varSeries(R.r, st.method, st.alpha, st);
    const b = backtest(R.r, VaR, ES, st.alpha);
    const lastV = VaR.at(-1), lastE = ES.at(-1);
    const tone = (z) => (z === 'Green' ? 'pos' : z === 'Red' ? 'neg' : '');
    k.update([
      { l: `Tomorrow's VaR ${pct(1 - st.alpha, 1)}`, v: pct(lastV, 2), tone: 'acc', d: rs(st.pos * 1e7 * (1 - Math.exp(-lastV))) },
      { l: `Tomorrow's ES`, v: pct(lastE, 2), d: rs(st.pos * 1e7 * (1 - Math.exp(-lastE))) },
      { l: 'Breach rate', v: pct(b.rate, 2), d: `${b.x} of ${b.T} days, expected ${pct(st.alpha, 1)}` },
      { l: 'Kupiec p-value', v: pval(b.kupiec.p), tone: b.kupiec.p < 0.05 ? 'neg' : 'pos', d: b.kupiec.p < 0.05 ? 'coverage rejected' : 'coverage fine' },
      { l: 'Christoffersen p-value', v: pval(b.chris.p), tone: b.chris.p < 0.05 ? 'neg' : 'pos', d: `${b.chris.n11} back-to-back breaches` },
      { l: 'Traffic light (250d)', v: b.zone, tone: tone(b.zone), d: `${b.last250} breaches` },
      { l: 'ES test Z2', v: fmt(b.z2, 2), tone: b.z2 < -0.7 ? 'neg' : 'pos' },
    ]);
    const x = b.idx.map((i) => R.date[i]);
    const br = b.idx.filter((_, j) => b.hits[j]);
    draw(c1, [
      { type: 'bar', x, y: b.idx.map((i) => R.r[i] * 100), name: 'Daily return', marker: { color: withAlpha(C.text2, 0.35) }, hovertemplate: '%{x}<br>%{y:.2f}%<extra></extra>' },
      line(x, b.idx.map((i) => -VaR[i] * 100), `−VaR ${pct(1 - st.alpha, 1)}`, C.c[0], { line: { width: 1.4, color: C.c[0] } }),
      line(x, b.idx.map((i) => -ES[i] * 100), '−ES', C.c[1], { line: { width: 1.1, color: C.c[1], dash: 'dot' } }),
      { type: 'scatter', mode: 'markers', x: br.map((i) => R.date[i]), y: br.map((i) => R.r[i] * 100), name: 'Breach', marker: { color: C.neg, size: 6, symbol: 'x' }, hovertemplate: 'breach %{x}<br>%{y:.2f}%<extra></extra>' },
    ], { xaxis: { type: 'date' }, yaxis: { title: { text: 'daily log return, %' } }, bargap: 0, hovermode: 'closest' });
    const roll = b.hits.map((_, j) => M.sum(b.hits.slice(Math.max(0, j - 249), j + 1)));
    draw(c2, [line(x, roll, 'Breaches, last 250 days', C.c[0], { line: { shape: 'hv', color: C.c[0], width: 1.6 } })],
      { xaxis: { type: 'date' }, yaxis: { title: { text: 'count' }, rangemode: 'tozero' }, shapes: [hline(250 * st.alpha, C.faint), ...(st.alpha === 0.01 ? [hline(4.5, C.warn, 'dash'), hline(9.5, C.neg, 'dash')] : [])] });
    lastCmp = METHODS.map(([m, lab]) => {
      const v = varSeries(R.r, m, st.alpha, st); const q = backtest(R.r, v.VaR, v.ES, st.alpha);
      return { method: lab, breach_rate: q.rate, kupiec_p: q.kupiec.p, christoffersen_p: q.chris.p, avg_var: q.avgVaR, z2: q.z2, zone: q.zone };
    });
    tb.innerHTML = '';
    tb.append(table({
      columns: [
        { key: 'method', label: 'Method' },
        { key: 'breach_rate', label: 'Breaches', num: true, fmt: (v) => pct(v, 2) },
        { key: 'kupiec_p', label: 'Kupiec p', num: true, fmt: pval, cls: (v) => (v < 0.05 ? 'n neg' : 'n') },
        { key: 'christoffersen_p', label: 'Christ. p', num: true, fmt: pval, cls: (v) => (v < 0.05 ? 'n neg' : 'n') },
        { key: 'avg_var', label: 'Avg VaR', num: true, fmt: (v) => pct(v, 2) },
        { key: 'z2', label: 'Z2', num: true, fmt: (v) => fmt(v, 2) },
        { key: 'zone', label: 'Zone', fmt: (v) => h('span', { class: `chip ${v === 'Green' ? 'pos' : v === 'Red' ? 'neg' : 'warn'}` }, v) },
      ], rows: lastCmp, maxHeight: 300,
    }));
  }, 80);
  upd();
}

// ------------------------------------------------------------------ 2. Correlation regimes
async function corr(root) {
  const { d, names } = await market();
  const C = colors();
  const N = d.date.length;
  const years = [...new Set(d.date.map((x) => +x.slice(0, 4)))];
  const st = { y0: 2024, y1: years.at(-1), a: 'NIFTY 50', b: 'GOLD (GOLDBEES)', regime: 'all', win: 60 };
  const k = kpis([]);
  const ctrl = h('div', { class: 'controls row' },
    slider({ label: 'From year', min: years[0], max: years.at(-1), value: st.y0, onInput: (v) => { st.y0 = Math.min(v, st.y1); upd(); } }),
    slider({ label: 'To year', min: years[0], max: years.at(-1), value: st.y1, onInput: (v) => { st.y1 = Math.max(v, st.y0); upd(); } }),
    seg({ label: 'Days used', options: [['all', 'All days'], ['calm', 'India VIX < 15'], ['stress', 'India VIX > 22']], value: st.regime, onChange: (v) => { st.regime = v; upd(); } }));
  const p0 = panel({ title: 'Correlation of daily returns', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Diversification is weakest when it is needed most. Compare the matrix on calm days (India VIX below 15) with stressed days (above 22): equity correlations rise, while gold and government bonds often move the other way. Returns of the S&P 500 are in rupees.' }), ctrl);
  const p1 = panel({ title: 'Correlation matrix', badge: 'live', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Rolling correlation of a pair', badge: 'live', span: 5 });
  const pa = select({ label: 'Asset A', options: names, value: st.a, onChange: (v) => { st.a = v; pair(); } });
  const pb = select({ label: 'Asset B', options: names, value: st.b, onChange: (v) => { st.b = v; pair(); } });
  const pw = slider({ label: 'Window (days)', min: 20, max: 250, step: 5, value: st.win, onInput: (v) => { st.win = v; pair(); } });
  const c2 = chartBox('short'); p2.body.append(h('div', { class: 'controls row' }, pa, pb, pw), c2);
  const p3 = panel({ title: 'Annualised volatility, 60-day rolling', badge: 'live', span: 12 });
  const vs = h('div', { class: 'row-flex', style: { marginBottom: '6px' } });
  const sel = new Set(['NIFTY 50', 'NIFTY BANK', 'GOLD (GOLDBEES)', 'NIFTY GS 10YR']);
  names.forEach((n) => vs.append(check({ label: n, value: sel.has(n), onChange: (on) => { on ? sel.add(n) : sel.delete(n); vols(); } })));
  const c3 = chartBox(); p3.body.append(vs, c3);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));
  const vix = d.series['INDIA VIX'];
  const ret = {}; names.forEach((n) => { const v = d.series[n]; ret[n] = v.map((x, i) => (i && x != null && v[i - 1] != null && x !== v[i - 1] ? Math.log(x / v[i - 1]) : null)); });
  function upd() {
    const idx = [];
    for (let i = 1; i < N; i++) {
      const y = +d.date[i].slice(0, 4); if (y < st.y0 || y > st.y1) continue;
      const vx = vix[i - 1];
      if (st.regime === 'calm' && !(vx < 15)) continue;
      if (st.regime === 'stress' && !(vx > 22)) continue;
      idx.push(i);
    }
    const cols = names.filter((n) => idx.filter((i) => ret[n][i] != null).length > 30);
    const z = cols.map((a) => cols.map((b) => {
      const xa = [], xb = []; for (const i of idx) if (ret[a][i] != null && ret[b][i] != null) { xa.push(ret[a][i]); xb.push(ret[b][i]); }
      return xa.length > 20 ? M.corr(xa, xb) : null;
    }));
    const short = (s) => s.replace('NIFTY ', '').replace(' (GOLDBEES)', '').replace(' (INR)', '');
    draw(c1, [{ type: 'heatmap', x: cols.map(short), y: cols.map(short), z, zmin: -1, zmax: 1, colorscale: [[0, '#1757ac'], [0.5, C.panel2 || '#383838'], [1, '#eb6263']],
      text: z.map((r) => r.map((v) => (v == null ? '' : v.toFixed(2)))), texttemplate: '%{text}', textfont: { size: 9, color: C.text2 },
      colorbar: { thickness: 10, tickfont: { size: 10, color: C.muted } }, hovertemplate: '%{y} · %{x}<br>ρ = %{z:.2f}<extra></extra>' }],
    { margin: { l: 90, b: 90 }, xaxis: { tickangle: -40 }, yaxis: { autorange: 'reversed' } });
    const eq = ['NIFTY BANK', 'NIFTY IT', 'NIFTY PHARMA', 'NIFTY FMCG', 'NIFTY METAL'].filter((n) => cols.includes(n));
    const avg = []; eq.forEach((a, i) => eq.slice(i + 1).forEach((b) => { const v = z[cols.indexOf(a)][cols.indexOf(b)]; if (v != null) avg.push(v); }));
    const g = cols.includes('GOLD (GOLDBEES)') ? z[cols.indexOf('NIFTY 50')][cols.indexOf('GOLD (GOLDBEES)')] : null;
    const bnd = cols.includes('NIFTY GS 10YR') ? z[cols.indexOf('NIFTY 50')][cols.indexOf('NIFTY GS 10YR')] : null;
    k.update([
      { l: 'Days used', v: String(idx.length) },
      { l: 'Average sector correlation', v: fmt(M.mean(avg), 2), tone: 'acc', d: 'bank, IT, pharma, FMCG, metal' },
      { l: 'NIFTY vs gold', v: g == null ? '–' : fmt(g, 2) },
      { l: 'NIFTY vs 10-year G-sec', v: bnd == null ? '–' : fmt(bnd, 2) },
    ]);
  }
  function pair() {
    const a = ret[st.a], b = ret[st.b], x = [], y = [];
    for (let i = st.win; i < N; i += 2) {
      const xa = [], xb = []; for (let j = i - st.win; j < i; j++) if (a[j] != null && b[j] != null) { xa.push(a[j]); xb.push(b[j]); }
      if (xa.length > st.win * 0.7) { x.push(d.date[i]); y.push(M.corr(xa, xb)); }
    }
    draw(c2, [line(x, y, 'rolling ρ', C.c[0], { line: { width: 1.4, color: C.c[0] } })], { xaxis: { type: 'date' }, yaxis: { range: [-1, 1], title: { text: 'correlation' } }, shapes: [hline(0, C.faint)], showlegend: false });
  }
  function vols() {
    const tr = [...sel].map((n, q) => {
      const r = ret[n], x = [], y = [];
      for (let i = 60; i < N; i += 2) { const w = []; for (let j = i - 60; j < i; j++) if (r[j] != null) w.push(r[j]); if (w.length > 40) { x.push(d.date[i]); y.push(M.std(w) * Math.sqrt(252) * 100); } }
      return line(x, y, n, C.c[q % 8], { line: { width: 1.5, color: C.c[q % 8] } });
    });
    draw(c3, tr, { xaxis: { type: 'date' }, yaxis: { title: { text: '% a year' }, rangemode: 'tozero' }, hovermode: 'x unified' });
  }
  upd(); pair(); vols();
}

// ------------------------------------------------------------------ 3. Portfolio stress
const SCENARIOS = [
  ['COVID crash', '2020-02-19', '2020-03-23'],
  ['Demonetisation', '2016-11-08', '2016-11-21'],
  ['IL&FS and NBFC scare', '2018-08-28', '2018-10-26'],
  ['Russia–Ukraine war', '2022-01-17', '2022-03-07'],
  ['Adani–Hindenburg', '2023-01-24', '2023-02-28'],
  ['2024 election result', '2024-06-03', '2024-06-04'],
  ['Brexit vote', '2016-06-23', '2016-06-27'],
  ['2015 China devaluation', '2015-08-10', '2015-08-24'],
];
async function stress(root) {
  const { d, names } = await market();
  const C = colors();
  const assets = ['NIFTY 50', 'NIFTY BANK', 'NIFTY IT', 'NIFTY PHARMA', 'NIFTY FMCG', 'NIFTY METAL', 'NIFTY MIDCAP 100', 'GOLD (GOLDBEES)', 'NIFTY GS 10YR', 'S&P 500 (INR)'].filter((n) => names.includes(n));
  const w = { 'NIFTY 50': 35, 'NIFTY BANK': 10, 'NIFTY IT': 5, 'NIFTY PHARMA': 5, 'NIFTY FMCG': 5, 'NIFTY METAL': 0, 'NIFTY MIDCAP 100': 5, 'GOLD (GOLDBEES)': 10, 'NIFTY GS 10YR': 20, 'S&P 500 (INR)': 5 };
  const st = { value: 10, win: 500, alpha: 0.01 };
  const k = kpis([]);
  const sliders = assets.map((n) => slider({ label: n.replace(' (GOLDBEES)', ''), min: 0, max: 100, value: w[n] || 0, fmt: (v) => v + '%', onInput: (v) => { w[n] = v; upd(); } }));
  const p0 = panel({ title: 'Your portfolio', badge: 'live', span: 4 });
  p0.body.append(h('div', { class: 'controls' }, numInput({ label: 'Portfolio value', suffix: 'Rs crore', value: st.value, onChange: (v) => { st.value = v; upd(); } }),
    ...sliders, h('p', { class: 'desc' }, 'Weights are normalised to 100%. The NIFTY Midcap 100 file ends in May 2026, so a portfolio holding it is measured to that date.')));
  const p1 = panel({ title: 'Historical scenario replay', sub: 'loss if each past episode happened again', badge: 'live', span: 8 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Where the risk comes from', sub: 'component VaR (Euler) vs weight', badge: 'live', span: 8 });
  const c2 = chartBox(); p2.body.append(c2, h('p', { class: 'desc' }, 'Component VaR splits portfolio VaR into the part due to each holding: weight × marginal VaR. A holding whose share of risk is far above its share of money is where to cut. Theory: Jorion (2006), Litterman (1996). Implementation: Sumukha K Nayak.'));
  const grid = h('div', { class: 'grid' }, p0.el, h('div', { class: 's8 stack' }, p1.el, p2.el));
  p1.el.classList.replace('s8', 's12'); p2.el.classList.replace('s8', 's12');
  root.append(h('div', { class: 'stack' }, k, grid));
  const idxOf = (dt) => { let i = d.date.findIndex((x) => x >= dt); return i < 0 ? d.date.length - 1 : i; };
  function upd() {
    const tot = M.sum(assets.map((n) => w[n] || 0)) || 1;
    const wt = assets.map((n) => (w[n] || 0) / tot);
    const res = SCENARIOS.map(([nm, a, b]) => {
      const i0 = Math.max(idxOf(a) - 1, 0), i1 = idxOf(b);
      const per = assets.map((n) => { const v = d.series[n]; return v[i0] != null && v[i1] != null ? v[i1] / v[i0] - 1 : 0; });
      return { nm, a, b, pnl: M.sum(per.map((r, j) => r * wt[j])), per };
    });
    // worst 20-day window in the data
    const pv = []; let val = 1; pv.push(1);
    const ret = assets.map((n) => d.series[n].map((x, i, v) => (i && x != null && v[i - 1] != null ? x / v[i - 1] - 1 : 0)));
    for (let i = 1; i < d.date.length; i++) { val *= 1 + M.sum(wt.map((q, j) => q * ret[j][i])); pv.push(val); }
    let worst = 0, wi = 0; for (let i = 20; i < pv.length; i++) { const r = pv[i] / pv[i - 20] - 1; if (r < worst) { worst = r; wi = i; } }
    res.push({ nm: 'Worst 20 days in data', a: d.date[wi - 20], b: d.date[wi], pnl: worst, per: assets.map((_, j) => d.series[assets[j]][wi] / d.series[assets[j]][wi - 20] - 1) });
    res.sort((x, y) => x.pnl - y.pnl);
    draw(c1, [{ type: 'bar', orientation: 'h', y: res.map((r) => `${r.nm} (${r.a} → ${r.b})`), x: res.map((r) => r.pnl * st.value), marker: { color: res.map((r) => (r.pnl < 0 ? withAlpha(C.neg, 0.85) : withAlpha(C.pos, 0.85))) },
      text: res.map((r) => pct(r.pnl, 1)), textposition: 'outside', cliponaxis: false, textfont: { size: 10.5, color: C.text2 },
      customdata: res.map((r) => assets.map((n, j) => `${n}: ${pct(r.per[j], 1)}`).join('<br>')), hovertemplate: '<b>%{y}</b><br>P&L Rs %{x:.2f} cr<br>%{customdata}<extra></extra>' }],
    { margin: { l: 280, r: 60 }, xaxis: { title: { text: 'profit or loss, Rs crore' } }, shapes: [vline(0, C.faint, 'solid')], showlegend: false });
    // covariance over last window
    const n0 = d.date.length - st.win;
    const R = assets.map((_, j) => ret[j].slice(n0));
    const cov = assets.map((_, a) => assets.map((_, b) => { const ma = M.mean(R[a]), mb = M.mean(R[b]); let s = 0; for (let t = 0; t < R[a].length; t++) s += (R[a][t] - ma) * (R[b][t] - mb); return s / (R[a].length - 1); }));
    const sw = cov.map((row) => M.sum(row.map((c, j) => c * wt[j])));
    const sp = Math.sqrt(M.sum(wt.map((q, j) => q * sw[j])));
    const z = -M.normInv(st.alpha);
    const comp = wt.map((q, j) => (q * sw[j]) / sp * z);
    const VaR = z * sp;
    const hist = []; for (let t = 0; t < R[0].length; t++) hist.push(M.sum(wt.map((q, j) => q * R[j][t])));
    const hsV = -M.quantile(hist, st.alpha);
    k.update([
      { l: '1-day VaR 99%, normal', v: rs(VaR * st.value * 1e7), tone: 'acc', d: pct(VaR, 2) + ' of value' },
      { l: '1-day VaR 99%, historical', v: rs(hsV * st.value * 1e7), d: 'last 500 days' },
      { l: 'Volatility a year', v: pct(sp * Math.sqrt(252), 1) },
      { l: 'Worst replay', v: pct(res[0].pnl, 1), tone: 'neg', d: res[0].nm },
      { l: 'Diversification benefit', v: pct(1 - VaR / M.sum(wt.map((q, j) => q * z * Math.sqrt(cov[j][j]))), 0), d: 'vs sum of stand-alone VaRs' },
    ]);
    draw(c2, [
      bars(assets.map((n) => n.replace(' (GOLDBEES)', '')), wt, 'Share of money', withAlpha(C.c[0], 0.5)),
      bars(assets.map((n) => n.replace(' (GOLDBEES)', '')), comp.map((c) => c / VaR), 'Share of VaR', C.c[1]),
    ], { barmode: 'group', yaxis: { tickformat: '.0%' }, xaxis: { tickangle: -25 } });
  }
  upd();
}

// ------------------------------------------------------------------ 4. Options and Greeks
function bs(S, K, T, r, q, v, type) {
  if (T <= 0) return { p: Math.max(type === 'C' ? S - K : K - S, 0), d: type === 'C' ? (S > K ? 1 : 0) : (S < K ? -1 : 0), g: 0, ve: 0, th: 0 };
  const sq = v * Math.sqrt(T), d1 = (Math.log(S / K) + (r - q + 0.5 * v * v) * T) / sq, d2 = d1 - sq;
  const Nd1 = M.normCdf(d1), Nd2 = M.normCdf(d2), nd1 = M.normPdf(d1), dq = Math.exp(-q * T), dr = Math.exp(-r * T);
  if (type === 'C') return { p: S * dq * Nd1 - K * dr * Nd2, d: dq * Nd1, g: dq * nd1 / (S * sq), ve: S * dq * nd1 * Math.sqrt(T) / 100, th: (-S * dq * nd1 * v / (2 * Math.sqrt(T)) - r * K * dr * Nd2 + q * S * dq * Nd1) / 365 };
  return { p: K * dr * (1 - Nd2) - S * dq * (1 - Nd1), d: -dq * (1 - Nd1), g: dq * nd1 / (S * sq), ve: S * dq * nd1 * Math.sqrt(T) / 100, th: (-S * dq * nd1 * v / (2 * Math.sqrt(T)) + r * K * dr * (1 - Nd2) - q * S * dq * (1 - Nd1)) / 365 };
}
async function options(root) {
  const d = await load('market');
  const C = colors();
  const spot0 = Math.round(d.series['NIFTY 50'].filter((x) => x != null).at(-1));
  const vix0 = d.series['INDIA VIX'].filter((x) => x != null).at(-1);
  const st = { S: spot0, vol: +(vix0 / 100).toFixed(3), r: 0.06, q: 0.012, days: 30, lot: 75, greek: 'd' };
  const round = (x) => Math.round(x / 50) * 50;
  const PRE = {
    'Long straddle': () => [['C', 1, round(st.S)], ['P', 1, round(st.S)]],
    'Bull call spread': () => [['C', 1, round(st.S)], ['C', -1, round(st.S * 1.04)]],
    'Iron condor': () => [['P', 1, round(st.S * 0.94)], ['P', -1, round(st.S * 0.97)], ['C', -1, round(st.S * 1.03)], ['C', 1, round(st.S * 1.06)]],
    'Protective put': () => [['F', 1, 0], ['P', 1, round(st.S * 0.97)]],
    'Covered call': () => [['F', 1, 0], ['C', -1, round(st.S * 1.03)]],
    'Butterfly': () => [['C', 1, round(st.S * 0.97)], ['C', -2, round(st.S)], ['C', 1, round(st.S * 1.03)]],
    'Short strangle': () => [['P', -1, round(st.S * 0.95)], ['C', -1, round(st.S * 1.05)]],
  };
  let legs = PRE['Long straddle']();
  const k = kpis([]);
  const legBox = h('div', { class: 'stack', style: { gap: '6px' } });
  const ctrl = h('div', { class: 'controls row' },
    select({ label: 'Strategy', options: Object.keys(PRE), value: 'Long straddle', onChange: (v) => { legs = PRE[v](); drawLegs(); upd(); } }),
    numInput({ label: 'NIFTY spot', value: st.S, onChange: (v) => { st.S = v; upd(); } }),
    slider({ label: 'Implied volatility', min: 0.05, max: 0.6, step: 0.005, value: st.vol, fmt: (v) => pct(v, 1), onInput: (v) => { st.vol = v; upd(); } }),
    slider({ label: 'Days to expiry', min: 1, max: 365, value: st.days, onInput: (v) => { st.days = v; upd(); } }),
    slider({ label: 'Interest rate', min: 0, max: 0.12, step: 0.0025, value: st.r, fmt: (v) => pct(v, 2), onInput: (v) => { st.r = v; upd(); } }),
    numInput({ label: 'Lot size', value: st.lot, onChange: (v) => { st.lot = v; upd(); } }));
  const p0 = panel({ title: 'Option strategy builder', sub: 'Black–Scholes–Merton, European, NIFTY', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: `Spot and volatility start at the latest NIFTY close (${spot0.toLocaleString('en-IN')}) and India VIX (${vix0}%). "F" is a long futures-like position in the index. Payoff is per lot. Theory: Black and Scholes (1973), Merton (1973). Implementation: Sumukha K Nayak.` }), ctrl, h('hr', { class: 'sep' }), legBox);
  const p1 = panel({ title: 'Profit and loss vs NIFTY level', badge: 'live', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Greek profile', badge: 'live', span: 5, actions: [seg({ options: [['d', 'Delta'], ['g', 'Gamma'], ['ve', 'Vega'], ['th', 'Theta']], value: st.greek, onChange: (v) => { st.greek = v; upd(); } })] });
  const c2 = chartBox('tall'); p2.body.append(c2);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el)));
  function drawLegs() {
    legBox.innerHTML = '';
    legs.forEach((L, i) => {
      const t = select({ options: [['C', 'Call'], ['P', 'Put'], ['F', 'Index']], value: L[0], onChange: (v) => { L[0] = v; upd(); } });
      const q = h('input', { type: 'number', value: L[1], step: 1, style: { width: '80px' } }); q.addEventListener('change', () => { L[1] = +q.value; upd(); });
      const s = h('input', { type: 'number', value: L[2], step: 50, style: { width: '110px' } }); s.addEventListener('change', () => { L[2] = +s.value; upd(); });
      legBox.append(h('div', { class: 'row-flex' }, h('span', { class: 'faint small', style: { width: '44px' } }, `Leg ${i + 1}`), t, h('span', { class: 'small muted' }, 'qty'), q, h('span', { class: 'small muted' }, 'strike'), s,
        button('Remove', () => { legs.splice(i, 1); drawLegs(); upd(); }, 'sm')));
    });
    legBox.append(h('div', {}, button('+ Add leg', () => { legs.push(['C', 1, round(st.S)]); drawLegs(); upd(); }, 'sm')));
  }
  function value(S, T) {
    let p = 0, dd = 0, g = 0, ve = 0, th = 0;
    for (const [t, q, K] of legs) {
      if (t === 'F') { p += q * S; dd += q; continue; }
      const o = bs(S, K, T, st.r, st.q, st.vol, t); p += q * o.p; dd += q * o.d; g += q * o.g; ve += q * o.ve; th += q * o.th;
    }
    return { p, d: dd, g, ve, th };
  }
  function upd() {
    const T = st.days / 365;
    const now = value(st.S, T);
    const xs = M.range(161, st.S * 0.8, st.S * 0.4 / 160);
    const cost = now.p;
    const atExp = xs.map((x) => (value(x, 0).p - cost) * st.lot);
    const today = xs.map((x) => (value(x, T).p - cost) * st.lot);
    const half = xs.map((x) => (value(x, T / 2).p - cost) * st.lot);
    const be = []; for (let i = 1; i < xs.length; i++) if (Math.sign(atExp[i]) !== Math.sign(atExp[i - 1])) be.push(xs[i - 1] + (xs[i] - xs[i - 1]) * (-atExp[i - 1]) / (atExp[i] - atExp[i - 1]));
    k.update([
      { l: 'Net premium (per lot)', v: rs(cost * st.lot), d: cost > 0 ? 'paid' : 'received' },
      { l: 'Delta', v: fmt(now.d * st.lot, 1), d: 'index units per lot' },
      { l: 'Gamma', v: fmt(now.g * st.lot, 4) },
      { l: 'Vega (per 1 vol pt)', v: rs(now.ve * st.lot) },
      { l: 'Theta (per day)', v: rs(now.th * st.lot), tone: now.th < 0 ? 'neg' : 'pos' },
      { l: 'Breakevens at expiry', v: be.length ? be.map((b) => int(b)).join(' / ') : '–' },
    ]);
    draw(c1, [
      line(xs, atExp, 'At expiry', C.c[1], { line: { color: C.c[1], width: 2 } }),
      line(xs, half, `${Math.round(st.days / 2)} days left`, C.c[2], { line: { color: C.c[2], width: 1.4, dash: 'dot' } }),
      line(xs, today, 'Today', C.c[0], { line: { color: C.c[0], width: 2 } }),
    ], { xaxis: { title: { text: 'NIFTY at valuation date' } }, yaxis: { title: { text: 'P&L per lot, Rs' } }, hovermode: 'x unified', shapes: [hline(0, C.faint, 'solid'), vline(st.S, C.text2, 'dot', 'spot')] });
    const g = st.greek;
    draw(c2, [line(xs, xs.map((x) => value(x, T)[g] * st.lot), { d: 'Delta', g: 'Gamma', ve: 'Vega', th: 'Theta' }[g], C.c[0])],
      { xaxis: { title: { text: 'NIFTY' } }, yaxis: { title: { text: 'per lot' } }, shapes: [hline(0, C.faint, 'solid'), vline(st.S, C.text2, 'dot')], showlegend: false });
  }
  drawLegs(); upd();
}
