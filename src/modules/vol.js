// Volatility Lab: built on the rough volatility research project (NIFTY 50 and Bank Nifty, 2010–2026).
import { h, panel, chartBox, kpis, slider, seg, select, check, button, table, read, idle, debounce, downloadCSV } from '../lib/ui.js';
import { draw, colors, line, thin, dots, bars, vline, hline, withAlpha } from '../lib/chart.js';
import { load, rows } from '../lib/data.js';
import * as M from '../lib/math.js';
import { fmt, pct, spct, pval } from '../lib/format.js';

export const meta = {
  title: 'Volatility Lab',
  sub: 'Rough volatility on Indian index data: measurement noise, news memory, forecasting and option-implied roughness.',
  tabs: [
    ['rough', 'Roughness & noise'],
    ['sim', 'Rough path simulator'],
    ['memory', 'News memory'],
    ['race', 'Forecast race'],
    ['surface', 'Option surface'],
    ['target', 'Vol targeting'],
    ['events', 'Event days'],
  ],
};

const IDX = [['NIFTY50', 'NIFTY 50'], ['BANKNIFTY', 'Bank Nifty']];
const LN4 = Math.sqrt(4 * Math.log(2));
const THEORY_NOISE = 0.0854;

export async function render(root, tab) {
  const fn = { rough, sim, memory, race, surface, target, events }[tab];
  return fn(root);
}

// ------------------------------------------------------------------ helpers
function logRange(s) {
  const y = new Array(s.h.length);
  for (let i = 0; i < s.h.length; i++) {
    const r = Math.log(s.h[i] / s.l[i]);
    y[i] = r > 0 ? Math.log(r / LN4) : NaN;
  }
  return y;
}

function seriesFor(d, idx, proxy, y0, y1) {
  const s = d[idx];
  if (proxy === 'rv5') {
    const out = { date: [], y: [] };
    s.rv5.date.forEach((t, i) => { const yr = +t.slice(0, 4); if (yr >= y0 && yr <= y1 && s.rv5.v[i] > 0) { out.date.push(t); out.y.push(0.5 * Math.log(s.rv5.v[i])); } });
    return out;
  }
  const y = logRange(s);
  const out = { date: [], y: [] };
  s.date.forEach((t, i) => { const yr = +t.slice(0, 4); if (yr >= y0 && yr <= y1 && isFinite(y[i])) { out.date.push(t); out.y.push(y[i]); } });
  return out;
}

const PAPER_H = {
  NIFTY50: { naive: 0.057, nc: 0.117, skew: 0.128, rh: 0.155 },
  BANKNIFTY: { naive: 0.061, nc: 0.120, skew: 0.118, rh: 0.128 },
};

// ------------------------------------------------------------------ 1. Roughness and noise
async function rough(root) {
  const d = await load('vol_series');
  const st = { idx: 'NIFTY50', proxy: 'range', y0: 2010, y1: 2026, L: 30, noise: THEORY_NOISE };
  const C = colors();

  const k = kpis([]);
  const ctrl = h('div', { class: 'controls row' },
    seg({ label: 'Index', options: IDX, value: st.idx, onChange: (v) => { st.idx = v; upd(); } }),
    seg({ label: 'Volatility measure', options: [['range', 'Daily range (Parkinson)'], ['rv5', '5-minute realised']], value: st.proxy, onChange: (v) => { st.proxy = v; if (v === 'rv5' && st.y0 < 2015) { y0.set(2015, true); st.y0 = 2015; } upd(); } }),
  );
  const y0 = slider({ label: 'From year', min: 2010, max: 2025, value: st.y0, onInput: (v) => { st.y0 = Math.min(v, st.y1 - 1); upd(); } });
  const y1 = slider({ label: 'To year', min: 2011, max: 2026, value: st.y1, onInput: (v) => { st.y1 = Math.max(v, st.y0 + 1); upd(); } });
  const L = slider({ label: 'Lags used (days)', min: 8, max: 60, value: st.L, onInput: (v) => { st.L = v; upd(); } });
  const nz = slider({ label: 'Noise variance σε²', min: 0, max: 0.2, step: 0.0005, value: st.noise, fmt: (v) => v.toFixed(4), onInput: (v) => { st.noise = v; upd(); } });
  const resetN = button('Theory value 0.0854', () => nz.set(THEORY_NOISE));
  const ctrl2 = h('div', { class: 'controls row' }, y0, y1, L, h('div', { class: 'ctl' }, nz, resetN));

  const pIntro = panel({ title: 'Is volatility rough, or is the measurement noisy?', badge: 'live', span: 12 });
  pIntro.body.append(
    h('p', { class: 'desc', html: 'Log volatility is measured each day from the high–low range. The range is a <b>noisy</b> measure: y<sub>t</sub> = log σ<sub>t</sub> + ε<sub>t</sub>. Noise adds a constant 2σε² to every point of the variogram m(Δ) = E[(y<sub>t+Δ</sub> − y<sub>t</sub>)²], which flattens the log–log slope and makes the naive estimate of the Hurst exponent H too small. The fit below removes that constant. All numbers are computed in your browser from the daily NSE data.' }),
    ctrl, ctrl2);

  const pVar = panel({ title: 'Variogram, log–log', sub: 'slope = 2H', badge: 'live', span: 7 });
  const cVar = chartBox('tall'); pVar.body.append(cVar);
  const pRead = panel({ title: 'Reading', span: 5 });
  const readBox = h('div'); pRead.body.append(readBox);

  const pSeries = panel({ title: 'Measured volatility against India VIX', sub: 'annualised, %', badge: 'live', span: 12 });
  const cSeries = chartBox(); pSeries.body.append(cSeries);

  const pRoll = panel({ title: 'Rolling H, 2-year window', sub: 'naive vs noise-corrected', badge: 'live', span: 12 });
  const cRoll = chartBox('short'); pRoll.body.append(h('p', { class: 'desc' }, 'Each point uses the 500 trading days up to that date. The naive estimate stays near 0.05 and seems to say volatility is extremely rough. The corrected estimate is about twice as large and moves less. This gap is the paper\'s first result.'), cRoll);

  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pIntro.el, pVar.el, pRead.el, pSeries.el, pRoll.el)));

  const vix = d.VIX;
  async function upd() {
    const s = seriesFor(d, st.idx, st.proxy, st.y0, st.y1);
    const m = M.variogram(s.y, st.L);
    const naive = M.hNaive(m);
    const nc = M.hCorrected(m, 2 * st.noise);
    const free = M.hCorrected(m, null);
    const lags = m.map((_, i) => i + 1);
    const noiseShare = (2 * st.noise) / m[0];
    k.update([
      { l: 'Naive H (GJR slope)', v: fmt(naive.H, 3), d: `paper: ${PAPER_H[st.idx].naive}` },
      { l: 'Noise-corrected H', v: fmt(nc.H, 3), tone: 'acc', d: `paper: ${PAPER_H[st.idx].nc}` },
      { l: 'Free-noise H', v: fmt(free.H, 3), d: `noise estimated ${fmt(free.c / 2, 3)}` },
      { l: 'Options-implied H', v: fmt(PAPER_H[st.idx].skew, 3), d: 'ATM skew, project result' },
      { l: 'Noise share of m(1)', v: pct(Math.min(noiseShare, 1), 0), d: 'part of the 1-day variogram' },
      { l: 'Days used', v: s.y.length.toLocaleString('en-IN'), d: `${s.date[0] || ''} to ${s.date.at(-1) || ''}` },
    ]);
    const fitNaive = lags.map((x) => naive.nu2 * x ** (2 * naive.H));
    const fitNc = lags.map((x) => nc.nu2 * x ** (2 * nc.H) + nc.c);
    const signal = lags.map((x) => nc.nu2 * x ** (2 * nc.H));
    draw(cVar, [
      dots(lags, m, 'Empirical m(Δ)', C.text2, { marker: { color: C.text2, size: 7 }, hovertemplate: 'lag %{x}<br>m = %{y:.4f}<extra></extra>' }),
      line(lags, fitNaive, `Naive power law, H = ${fmt(naive.H, 3)}`, C.c[1], { line: { color: C.c[1], width: 2, dash: 'dash' } }),
      line(lags, fitNc, `Rough + noise fit, H = ${fmt(nc.H, 3)}`, C.c[0]),
      thin(lags, signal, 'Signal part ν²Δ^2H', C.c[2], { line: { color: C.c[2], width: 1.5, dash: 'dot' } }),
    ], {
      xaxis: { type: 'log', title: { text: 'lag Δ (trading days)' } },
      yaxis: { type: 'log', title: { text: 'm(2, Δ)' } },
      shapes: st.noise > 0 ? [hline(2 * st.noise, C.faint)] : [],
      annotations: st.noise > 0 ? [{ x: 1, xref: 'paper', xanchor: 'right', y: Math.log10(2 * st.noise), yref: 'y', text: 'noise floor 2σε²', showarrow: false, font: { size: 10, color: C.faint }, yanchor: 'bottom' }] : [],
      legend: { y: 1.12 },
    });
    readBox.innerHTML = '';
    const ratio = nc.H / naive.H;
    readBox.append(read(
      `With σε² = <b>${st.noise.toFixed(4)}</b>, the corrected H is <b>${fmt(nc.H, 3)}</b>, ${isFinite(ratio) ? fmt(ratio, 1) + ' times' : ''} the naive ${fmt(naive.H, 3)}.`,
      st.proxy === 'range'
        ? `The value 0.0854 is the variance of the log range for Brownian motion, so it is not tuned to the data. Letting the fit choose the noise freely gives σε² ≈ ${fmt(free.c / 2, 3)} and H = ${fmt(free.H, 3)}; the project uses the theory value because its Monte Carlo error was four times lower (RMSE 0.018 against 0.072 for the naive slope).`
        : `5-minute realised variance has much less noise, so the naive slope is already close to the corrected range estimate (project: 0.118 / 0.134). This is the independent check that the correction is right.`,
      `Set the noise to 0 and the two fits coincide: the whole difference comes from the constant. Push it above the first variogram point and the fit breaks, because noise cannot be larger than the total 1-day variation.`,
      '<b>Interview line:</b> "The range is a noisy measure. Noise adds a constant to the variogram, which biases H down. After the correction H is about 0.12, and option prices agree."',
    ));
    // series chart
    const ann = s.y.map((v) => Math.exp(v) * Math.sqrt(252) * 100);
    const sm = ann.map((_, i) => { const a = Math.max(0, i - 20); let t = 0; for (let j = a; j <= i; j++) t += ann[j]; return t / (i - a + 1); });
    const vx = { x: [], y: [] };
    vix.date.forEach((t, i) => { const yr = +t.slice(0, 4); if (yr >= st.y0 && yr <= st.y1) { vx.x.push(t); vx.y.push(vix.v[i]); } });
    draw(cSeries, [
      thin(s.date, ann, st.proxy === 'rv5' ? '5-min realised vol' : 'Range vol (daily)', withAlpha(C.c[0], 0.35), { hovertemplate: '%{x}<br>%{y:.1f}%<extra></extra>' }),
      line(s.date, sm, '21-day average', C.c[0], { line: { color: C.c[0], width: 1.6 } }),
      line(vx.x, vx.y, 'India VIX', C.c[1], { line: { color: C.c[1], width: 1.4 } }),
    ], { yaxis: { title: { text: '% a year' }, rangemode: 'tozero' }, xaxis: { type: 'date', rangeslider: { visible: false } }, hovermode: 'x unified' });
    rollH(s);
  }
  const rollH = debounce(async (s) => {
    await idle(() => {
      const W = 500, step = 10, xs = [], hn = [], hc = [];
      for (let e = W; e <= s.y.length; e += step) {
        const m = M.variogram(s.y.slice(e - W, e), Math.min(st.L, 30));
        xs.push(s.date[e - 1]); hn.push(M.hNaive(m).H); hc.push(M.hCorrected(m, 2 * st.noise).H);
      }
      draw(cRoll, [
        line(xs, hn, 'Naive', C.c[1], { line: { color: C.c[1], width: 1.6, dash: 'dash' } }),
        line(xs, hc, 'Noise-corrected', C.c[0]),
      ], { yaxis: { title: { text: 'H' }, rangemode: 'tozero' }, xaxis: { type: 'date' }, hovermode: 'x unified', shapes: [hline(0.5, C.faint)] });
    });
  }, 150);
  upd();
}

// ------------------------------------------------------------------ 2. Simulator
async function sim(root) {
  const C = colors();
  const st = { H: 0.12, nu: 0.27, noise: THEORY_NOISE, n: 2048, seed: 11, alpha: 0.003, cmp: true };
  const k = kpis([]);
  const sH = slider({ label: 'True H', min: 0.02, max: 0.9, step: 0.01, value: st.H, fmt: (v) => v.toFixed(2), onInput: (v) => { st.H = v; upd(); } });
  const sNu = slider({ label: 'Vol of vol ν (per day^H)', min: 0.05, max: 0.6, step: 0.01, value: st.nu, fmt: (v) => v.toFixed(2), onInput: (v) => { st.nu = v; upd(); } });
  const sNz = slider({ label: 'Measurement noise σε²', min: 0, max: 0.2, step: 0.0005, value: st.noise, fmt: (v) => v.toFixed(4), onInput: (v) => { st.noise = v; upd(); } });
  const sA = slider({ label: 'Mean reversion per day', min: 0, max: 0.05, step: 0.001, value: st.alpha, fmt: (v) => v.toFixed(3), onInput: (v) => { st.alpha = v; upd(); } });
  const nSel = seg({ label: 'Days', options: [[1024, '1,024'], [2048, '2,048'], [4096, '4,096']], value: st.n, onChange: (v) => { st.n = +v; upd(); } });
  const cmp = check({ label: 'Show a Brownian path (H = 0.5) with the same shocks', value: st.cmp, onChange: (v) => { st.cmp = v; upd(); } });
  const regen = button('New random path', () => { st.seed++; upd(); }, 'primary');

  const p1 = panel({ title: 'Simulated rough volatility', sub: 'σt = exp(xt), annualised', badge: 'sim', span: 8 });
  const c1 = chartBox('tall');
  p1.body.append(c1);
  const pc = panel({ title: 'Controls', span: 4 });
  pc.body.append(h('div', { class: 'controls' }, sH, sNu, sNz, sA, nSel, cmp, h('div', { class: 'row-flex' }, regen)),
    h('hr', { class: 'sep' }),
    h('p', { class: 'desc', html: 'x<sub>t</sub> follows fractional Brownian motion with Hurst exponent H (Davies–Harte method, computed by FFT in your browser). The observed series adds noise: y<sub>t</sub> = x<sub>t</sub> + ε<sub>t</sub>. Small H gives the jagged, "rough" paths seen in real volatility. H = 0.5 is an ordinary random walk.' }));
  const p2 = panel({ title: 'Can we recover H from the noisy series?', badge: 'sim', span: 6 });
  const c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'Monte Carlo: bias of the two estimators', badge: 'sim', span: 6 });
  const c3 = chartBox();
  const mcBtn = button('Run 200 simulations', () => runMC(), 'primary');
  const mcInfo = h('div', { class: 'small muted' }, 'Same H, ν and noise as above, 1,024 days each. This repeats the project\'s Monte Carlo check.');
  p3.body.append(h('div', { class: 'row-flex' }, mcBtn, mcInfo), c3);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p1.el, pc.el, p2.el, p3.el)));

  function path(H, R, n) {
    const g = M.fgn(n, H, R);
    const x = new Array(n); let v = 0;
    for (let i = 0; i < n; i++) { v = v + st.nu * g[i] - st.alpha * v; x[i] = v; }
    return x;
  }
  function upd() {
    const R = M.rng(st.seed);
    const x = path(st.H, R, st.n);
    const Rn = M.rng(st.seed + 1000);
    const sd = Math.sqrt(st.noise);
    const y = x.map((v) => v + sd * Rn.n());
    const base = Math.log(0.15 / Math.sqrt(252));
    const t = M.range(st.n);
    const tr = [
      thin(t, y.map((v) => Math.exp(base + v) * Math.sqrt(252) * 100), 'Observed (with noise)', withAlpha(C.faint, 0.6)),
      line(t, x.map((v) => Math.exp(base + v) * Math.sqrt(252) * 100), `True volatility, H = ${st.H.toFixed(2)}`, C.c[0], { line: { color: C.c[0], width: 1.4 } }),
    ];
    if (st.cmp) {
      const xb = path(0.5, M.rng(st.seed), st.n);
      tr.push(line(t, xb.map((v) => Math.exp(base + v) * Math.sqrt(252) * 100), 'Brownian, H = 0.5', C.c[1], { line: { color: C.c[1], width: 1.3 } }));
    }
    draw(c1, tr, { yaxis: { type: 'log', title: { text: '% a year (log scale)' } }, xaxis: { title: { text: 'day' } }, hovermode: 'x unified' });
    const m = M.variogram(y, 30), mt = M.variogram(x, 30);
    const nv = M.hNaive(m), nc = M.hCorrected(m, 2 * st.noise), tr0 = M.hNaive(mt);
    const lags = M.range(30, 1);
    draw(c2, [
      dots(lags, m, 'Observed series', C.text2, { marker: { size: 6, color: C.text2 } }),
      dots(lags, mt, 'True series (no noise)', C.c[2], { marker: { size: 6, color: C.c[2] } }),
      line(lags, lags.map((l) => nv.nu2 * l ** (2 * nv.H)), `Naive fit H = ${fmt(nv.H, 3)}`, C.c[1], { line: { dash: 'dash', color: C.c[1], width: 2 } }),
      line(lags, lags.map((l) => nc.nu2 * l ** (2 * nc.H) + nc.c), `Corrected fit H = ${fmt(nc.H, 3)}`, C.c[0]),
    ], { xaxis: { type: 'log', title: { text: 'lag' } }, yaxis: { type: 'log', title: { text: 'variogram' } } });
    k.update([
      { l: 'True H', v: fmt(st.H, 3) },
      { l: 'Naive estimate', v: fmt(nv.H, 3), tone: Math.abs(nv.H - st.H) > 0.03 ? 'neg' : '', d: `error ${spct(nv.H - st.H, 1).replace('%', '')}`.replace('error ', 'error ') },
      { l: 'Noise-corrected estimate', v: fmt(nc.H, 3), tone: 'acc', d: `error ${fmt(nc.H - st.H, 3)}` },
      { l: 'Slope of the true series', v: fmt(tr0.H, 3), d: 'what we would see without noise' },
    ]);
  }
  async function runMC() {
    mcBtn.disabled = true;
    const N = 200, est = { n: [], c: [] };
    for (let i = 0; i < N; i++) {
      const R = M.rng(5000 + i), Rn = M.rng(9000 + i), sd = Math.sqrt(st.noise);
      const x = path(st.H, R, 1024);
      const y = x.map((v) => v + sd * Rn.n());
      const m = M.variogram(y, 30);
      est.n.push(M.hNaive(m).H); est.c.push(M.hCorrected(m, 2 * st.noise).H);
      if (i % 20 === 19) { mcInfo.textContent = `Running… ${i + 1} of ${N}`; await idle(() => 0); }
    }
    const rmse = (a) => Math.sqrt(M.mean(a.map((v) => (v - st.H) ** 2)));
    mcInfo.textContent = `RMSE naive ${fmt(rmse(est.n), 3)}, corrected ${fmt(rmse(est.c), 3)}. Mean naive ${fmt(M.mean(est.n), 3)}, corrected ${fmt(M.mean(est.c), 3)}, true ${st.H.toFixed(2)}.`;
    draw(c3, [
      { type: 'histogram', x: est.n, name: 'Naive', marker: { color: withAlpha(C.c[1], 0.75) }, nbinsx: 30 },
      { type: 'histogram', x: est.c, name: 'Noise-corrected', marker: { color: withAlpha(C.c[0], 0.75) }, nbinsx: 30 },
    ], { barmode: 'overlay', xaxis: { title: { text: 'estimated H' } }, yaxis: { title: { text: 'count' } }, shapes: [vline(st.H, C.text, 'solid', 'true H')] });
    mcBtn.disabled = false;
  }
  upd();
  draw(c3, [], { xaxis: { title: { text: 'estimated H' } }, annotations: [{ text: 'Press "Run 200 simulations"', showarrow: false, x: 0.5, y: 0.5, xref: 'paper', yref: 'paper', font: { color: C.faint } }] });
}

// ------------------------------------------------------------------ 3. News memory
async function memory(root) {
  const t = await load('vol_tables');
  const C = colors();
  const h3 = rows(t.h3);
  const st = { Hc: 0.207, Hn: 0.0126, lam: 0, K: 30, log: false, shockC: 20, shockN: 20 };
  const k = kpis([]);
  const presets = [['custom', 'Custom'], ...h3.map((r, i) => [String(i), r.series.replace('|', ' · ').replace('NIFTY50', 'NIFTY 50').replace('BANKNIFTY', 'Bank Nifty').replace('Parkinson', 'range')])];
  const pre = select({ label: 'Project estimate', options: presets, value: '2', onChange: (v) => { if (v === 'custom') return; const r = h3[+v]; sHc.set(+r.H_c.toFixed(3), true); sHn.set(+r.H_n.toFixed(3), true); st.Hc = r.H_c; st.Hn = r.H_n; upd(); } });
  const sHc = slider({ label: 'H own session (returns, India VIX)', min: 0.005, max: 0.49, step: 0.001, value: st.Hc, fmt: (v) => v.toFixed(3), onInput: (v) => { st.Hc = v; pre.set('custom'); upd(); } });
  const sHn = slider({ label: 'H overnight (gap, US news)', min: 0.005, max: 0.49, step: 0.001, value: st.Hn, fmt: (v) => v.toFixed(3), onInput: (v) => { st.Hn = v; pre.set('custom'); upd(); } });
  const sL = slider({ label: 'Mean reversion λ per day', min: 0, max: 0.05, step: 0.0005, value: st.lam, fmt: (v) => v.toFixed(4), onInput: (v) => { st.lam = v; upd(); } });
  const sK = slider({ label: 'Days shown', min: 10, max: 120, value: st.K, onInput: (v) => { st.K = v; upd(); } });
  const lg = check({ label: 'Log scale', value: st.log, onChange: (v) => { st.log = v; upd(); } });
  const sSc = slider({ label: 'Day-1 jump, own-session shock', min: 0, max: 100, value: st.shockC, fmt: (v) => '+' + v + '%', onInput: (v) => { st.shockC = v; upd(); } });
  const sSn = slider({ label: 'Day-1 jump, overnight shock', min: 0, max: 100, value: st.shockN, fmt: (v) => '+' + v + '%', onInput: (v) => { st.shockN = v; upd(); } });

  const p0 = panel({ title: 'Volatility forgets the overnight gap but remembers its own shocks', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Model M7 lets each type of news enter log volatility through its own rough kernel K(t) = t<sup>H−½</sup>/Γ(H+½). A small H means the effect dies fast. The kernel is approximated by 20 exponential factors (a Markov lift) so it can sit inside a Kalman filter. The response k days after a unit shock is R(k) = Σ c<sub>i</sub> ψ<sub>i</sub> e<sup>−κ<sub>i</sub>(k−1)</sup>. The curves here use an analytical lift computed in your browser, so their half-lives differ from the paper\'s NNLS lift by about 0.1 day.' }));
  const p1 = panel({ title: 'Impulse response, scaled to day 1', badge: 'live', span: 8 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const pc = panel({ title: 'Controls', span: 4 });
  pc.body.append(h('div', { class: 'controls' }, pre, sHc, sHn, sL, sK, lg));
  const p2 = panel({ title: 'What a shock does to volatility', sub: 'multiplier on normal volatility', badge: 'live', span: 8 });
  const c2 = chartBox(); p2.body.append(c2);
  const p2c = panel({ title: 'Shock sizes', span: 4 });
  p2c.body.append(h('div', { class: 'controls' }, sSc, sSn), h('hr', { class: 'sep' }), h('p', { class: 'desc' }, 'Give both shocks the same day-1 effect and compare how long each lasts. A gap-down at the open lifts volatility sharply but the effect is mostly gone in two days. A sell-off inside the session, or a jump in India VIX, keeps volatility high for a week or more.'));
  const p3 = panel({ title: 'Kernel shapes', sub: 'how H sets memory', badge: 'live', span: 5 });
  const c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Project estimates (M7, full sample)', badge: 'real', span: 7 });
  p4.body.append(table({
    columns: [
      { key: 'series', label: 'Index · target', fmt: (v) => v.replace('|', ' · ').replace('Parkinson', 'range') },
      { key: 'H_c', label: 'H own', num: true, fmt: (v) => fmt(v, 3) },
      { key: 'H_n', label: 'H overnight', num: true, fmt: (v) => fmt(v, 3) },
      { key: 'hl_own', label: 'Half-life own (d)', num: true, fmt: (v) => fmt(v, 2) },
      { key: 'hl_overnight', label: 'Half-life overnight (d)', num: true, fmt: (v) => fmt(v, 2) },
      { key: 'LR', label: 'LR, H own = H overnight', num: true, fmt: (v) => fmt(v, 1) },
    ], rows: h3, maxHeight: 260,
  }), h('p', { class: 'desc', style: { marginTop: '8px' } }, 'Bootstrap p-value of the LR test is 0.01 in each case (99 simulated histories). H overnight sits at its lower bound, so only an upper bound on it is meaningful. The difference holds in all 24 annual windows and in 5 of 8 global markets.'));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, pc.el, p2.el, p2c.el, p3.el, p4.el)));

  function upd() {
    const Rc = M.impulse(st.Hc, st.lam, st.K), Rn = M.impulse(st.Hn, st.lam, st.K);
    const hc = M.halfLife(M.impulse(st.Hc, st.lam, 400)), hn = M.halfLife(M.impulse(st.Hn, st.lam, 400));
    const days = M.range(st.K, 1);
    const rc = Rc.map((v) => v / Rc[0]), rn = Rn.map((v) => v / Rn[0]);
    k.update([
      { l: 'Half-life, own-session news', v: isFinite(hc) ? fmt(hc, 2) + ' d' : '> 400 d', tone: 'acc' },
      { l: 'Half-life, overnight news', v: isFinite(hn) ? fmt(hn, 2) + ' d' : '> 400 d' },
      { l: 'Ratio', v: isFinite(hc / hn) ? fmt(hc / hn, 1) + 'x' : '–', d: 'own vs overnight' },
      { l: 'Left after 10 days, own', v: pct(M.impulse(st.Hc, st.lam, 11)[10] / Rc[0], 0) },
      { l: 'Left after 10 days, overnight', v: pct(M.impulse(st.Hn, st.lam, 11)[10] / Rn[0], 0) },
    ]);
    draw(c1, [
      line(days, rc, `Own session, H = ${st.Hc.toFixed(3)}`, C.c[0], { hovertemplate: 'day %{x}<br>%{y:.3f}<extra>own</extra>' }),
      line(days, rn, `Overnight, H = ${st.Hn.toFixed(3)}`, C.c[1], { hovertemplate: 'day %{x}<br>%{y:.3f}<extra>overnight</extra>' }),
    ], {
      xaxis: { title: { text: 'days after the shock' } }, yaxis: { type: st.log ? 'log' : 'linear', title: { text: 'response / day-1 response' } },
      shapes: [hline(0.5, C.faint), ...(isFinite(hc) && hc < st.K ? [vline(1 + hc, C.c[0])] : []), ...(isFinite(hn) && hn < st.K ? [vline(1 + hn, C.c[1])] : [])],
    });
    const a = Math.log(1 + st.shockC / 100), b = Math.log(1 + st.shockN / 100);
    const d0 = [0, ...days];
    draw(c2, [
      line(d0, [1, ...rc.map((v) => Math.exp(a * v))], 'Own-session shock', C.c[0], { line: { shape: 'hv', color: C.c[0], width: 2 } }),
      line(d0, [1, ...rn.map((v) => Math.exp(b * v))], 'Overnight shock', C.c[1], { line: { shape: 'hv', color: C.c[1], width: 2 } }),
    ], { xaxis: { title: { text: 'days after the shock' } }, yaxis: { title: { text: 'volatility ÷ normal' }, tickformat: '.2f' }, hovermode: 'x unified', shapes: [hline(1, C.faint)] });
    const tt = M.range(200, 0.05, 0.1);
    const Hs = [0.05, 0.1, 0.2, 0.3, 0.5];
    draw(c3, Hs.map((H, i) => line(tt, tt.map((x) => x ** (H - 0.5) / M.gamma(H + 0.5)), `H = ${H}`, C.c[i], { line: { width: 1.8, color: C.c[i] } })),
      { xaxis: { title: { text: 't (days)' }, type: 'log' }, yaxis: { type: 'log', title: { text: 'K(t)' } } });
  }
  upd();
}

// ------------------------------------------------------------------ 4. Forecast race
async function race(root) {
  const t = await load('vol_tables');
  const C = colors();
  const R2 = rows(t.race2), R1 = rows(t.race), REG = rows(t.regimes), HS = rows(t.Hsens);
  const st = { idx: 'NIFTY50', h: 1, target: 'Parkinson (check)', bench: 'HAR-X' };
  const ctrl = h('div', { class: 'controls row' },
    seg({ label: 'Index', options: IDX, value: st.idx, onChange: (v) => { st.idx = v; upd(); } }),
    seg({ label: 'Horizon', options: [[1, '1 day'], [5, '5 days'], [22, '22 days']], value: st.h, onChange: (v) => { st.h = +v; upd(); } }),
    seg({ label: 'Target', options: [['Parkinson (check)', 'Range'], ['RV5', '5-min RV']], value: st.target, onChange: (v) => { st.target = v; upd(); } }),
    seg({ label: 'Benchmark', options: [['HAR-X', 'HAR-X'], ['HAR-X+VIX', 'HAR-X + VIX'], ['HAR-log', 'HAR-log']], value: st.bench, onChange: (v) => { st.bench = v; upd(); } }),
  );
  const k = kpis([]);
  const p0 = panel({ title: 'Out-of-sample forecasting race, 2015–2026', badge: 'real', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'About 2,640 forecasts per index, made on an expanding window and re-estimated every 250 days. Loss is <b>QLIKE</b>, which penalises under-forecasting volatility. Gains are % reduction in average loss against the chosen benchmark. Significance comes from Diebold–Mariano tests with Newey–West errors. Solid bars are significant at 5%, faded bars are not.' }), ctrl);
  const p1 = panel({ title: 'Gain in QLIKE against the benchmark', badge: 'real', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Full table', badge: 'real', span: 5, actions: [button('CSV', () => downloadCSV('forecast_race.csv', R2), 'sm')] });
  const tblBox = h('div'); p2.body.append(tblBox);
  const p3 = panel({ title: 'What each step of the model ladder adds', sub: '1 day, gain vs HAR-log', badge: 'real', span: 6 });
  const c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Gain by market regime', sub: '1 day, vs HAR-log', badge: 'real', span: 6 });
  const c4 = chartBox(); p4.body.append(c4);
  const p5 = panel({ title: 'Which H forecasts best?', sub: 'H fixed by hand, 1 day', badge: 'real', span: 6 });
  const c5 = chartBox('short'); p5.body.append(c5, h('p', { class: 'desc' }, 'Forecasts are best at H around 0.16–0.20, a little smoother than the theory-noise estimate of about 0.10. H is best quoted as a range of 0.1 to 0.2.'));
  const p6 = panel({ title: 'Reading', span: 6 });
  p6.body.append(read(
    '<b>Roughness alone does not beat HAR.</b> M1 and M2 tie with HAR-log (gains of 0.1–0.5%). The gain comes from putting news and the Indian calendar through the rough kernel.',
    '<b>M7 is the best one-day model</b> in both indices: +7.0% / +5.2% against HAR-X on the range (p = 0.003 / 0.001), and +6.2% on 5-minute RV. It ties with HAR-X + VIX, which uses the VIX level that M7 does not.',
    '<b>Longer horizons:</b> M7 is 9–14% better than HAR-X at 5 and 22 days but not significant. The paper makes no claim there.',
    '<b>Honest negatives:</b> the Transformer denoiser did no better than ridge on the test set, and the classic RFSV forecast is among the worst models.',
  ));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el, p4.el, p5.el, p6.el)));

  function upd() {
    const sel = R2.filter((r) => r.index === st.idx && r.h === st.h && r.target === st.target);
    const gk = `gain vs ${st.bench} %`, pk = `p vs ${st.bench}`;
    const list = sel.filter((r) => r.model !== st.bench).sort((a, b) => a[gk] - b[gk]);
    const rough = (m) => /^M\d|Rough|Combo/.test(m);
    draw(c1, [{
      type: 'bar', orientation: 'h', y: list.map((r) => r.model), x: list.map((r) => r[gk]),
      marker: { color: list.map((r) => withAlpha(rough(r.model) ? C.c[0] : C.c[3], r[pk] < 0.05 ? 0.95 : 0.35)), line: { width: 0 } },
      text: list.map((r) => `${r[gk] > 0 ? '+' : ''}${r[gk].toFixed(1)}%`), textposition: 'outside', cliponaxis: false, textfont: { size: 10.5, color: C.text2 },
      customdata: list.map((r) => [r.QLIKE, r[pk], r.MCS_p]),
      hovertemplate: '<b>%{y}</b><br>gain %{x:.2f}%<br>QLIKE %{customdata[0]:.4f}<br>p = %{customdata[1]:.3f}<br>MCS p = %{customdata[2]:.2f}<extra></extra>',
    }], { margin: { l: 150, r: 50 }, xaxis: { title: { text: `% gain vs ${st.bench}` }, zeroline: true }, yaxis: { automargin: true }, bargap: 0.35, showlegend: false });
    const best = sel.slice().sort((a, b) => a.QLIKE - b.QLIKE)[0];
    const m7 = sel.find((r) => r.model === 'M7');
    k.update([
      { l: 'Lowest loss', v: best.model, tone: 'acc', d: `QLIKE ${best.QLIKE.toFixed(4)}` },
      { l: `M7 vs ${st.bench}`, v: m7 && st.bench !== 'M7' ? spct(m7[gk] / 100, 1) : '–', tone: m7 && m7[gk] > 0 ? 'pos' : 'neg', d: m7 ? `p = ${pval(m7[pk])}` : '' },
      { l: 'M7 in model confidence set', v: m7 ? (m7.MCS_p >= 0.1 ? 'Yes' : 'No') : '–', d: m7 ? `MCS p = ${m7.MCS_p.toFixed(2)}` : '' },
      { l: 'Forecasts', v: (best.n || 0).toLocaleString('en-IN'), d: 'out of sample' },
    ]);
    tblBox.innerHTML = '';
    tblBox.append(table({
      columns: [
        { key: 'model', label: 'Model' },
        { key: 'QLIKE', label: 'QLIKE', num: true, fmt: (v) => v.toFixed(4) },
        { key: gk, label: 'Gain %', num: true, fmt: (v) => (v === undefined ? '–' : (v > 0 ? '+' : '') + v.toFixed(2)), cls: (v) => (v > 0 ? 'n pos' : 'n neg') },
        { key: pk, label: 'p', num: true, fmt: (v) => pval(v) },
        { key: 'MCS_p', label: 'MCS p', num: true, fmt: (v) => v.toFixed(2) },
      ], rows: sel, initialSort: ['QLIKE', 1], maxHeight: 400,
    }));
    // ladder from phase 17 (models fixed in advance) plus M7 from the final race
    const lad = ['M1', 'M2', 'M3', 'M4', 'M5', 'M5f'];
    const l1 = R1.filter((r) => r.index === st.idx && r.h === 1);
    const lv = lad.map((m) => l1.find((r) => r.model === m)).filter(Boolean);
    const m7r = R2.find((r) => r.index === st.idx && r.h === 1 && r.target === 'Parkinson (check)' && r.model === 'M7');
    const harx = l1.find((r) => r.model === 'HAR-X');
    const xs = [...lv.map((r) => r.model), 'M7'], ys = [...lv.map((r) => r['gain vs HAR-log %']), m7r ? m7r['gain vs HAR-log %'] : null];
    draw(c3, [
      { type: 'bar', x: xs, y: ys, marker: { color: xs.map((_, i) => withAlpha(C.c[0], 0.45 + 0.55 * (i / (xs.length - 1)))) }, text: ys.map((v) => v.toFixed(1) + '%'), textposition: 'outside', cliponaxis: false, textfont: { size: 10.5, color: C.text2 }, hovertemplate: '%{x}: %{y:.2f}%<extra></extra>', name: 'Rough model' },
    ], {
      yaxis: { title: { text: '% gain vs HAR-log' } }, showlegend: false,
      shapes: harx ? [hline(harx['gain vs HAR-log %'], C.c[3], 'dash')] : [],
      annotations: harx ? [{ x: 0, xref: 'paper', xanchor: 'left', y: harx['gain vs HAR-log %'], text: `HAR-X ${harx['gain vs HAR-log %'].toFixed(1)}%`, showarrow: false, yanchor: 'bottom', font: { size: 10, color: C.c[3] } }] : [],
    });
    const reg = REG.filter((r) => r.index === st.idx);
    const regs = [...new Set(reg.map((r) => r.regime))];
    const models = ['HAR-X', 'M5', 'M5f', 'M5-Q'];
    draw(c4, models.map((m, i) => ({
      type: 'bar', name: m, x: regs.map((g) => g.replace(' (Feb 15 - Jun 30 2020)', '').replace(' (not top-10% vol)', '').replace(' (top 10%, causal)', '')),
      y: regs.map((g) => (reg.find((r) => r.regime === g && r.model === m) || {})['gain vs HAR-log %'] ?? null),
      marker: { color: C.c[i === 0 ? 3 : i - 1] }, hovertemplate: `${m}<br>%{x}: %{y:.1f}%<extra></extra>`,
    })), { barmode: 'group', yaxis: { title: { text: '% gain vs HAR-log' } }, bargap: 0.25 });
    const hs = HS.filter((r) => r.index === st.idx && r.h === 1);
    draw(c5, ['M1', 'M5'].map((m, i) => {
      const r = hs.filter((x) => x.model === m);
      return line(r.map((x) => x.H_eff), r.map((x) => x['gain %']), `${m} vs ${r[0]?.benchmark}`, C.c[i], { mode: 'lines+markers', marker: { size: 7 } });
    }), { xaxis: { title: { text: 'H used' } }, yaxis: { title: { text: '% gain' } }, shapes: [hline(0, C.faint)] });
  }
  upd();
}

// ------------------------------------------------------------------ 5. Option surface
async function surface(root) {
  const [S, cal] = await Promise.all([load('iv_surface'), load('calibration')]);
  const C = colors();
  const CAL = rows(cal);
  const st = { u: 'NIFTY50', i: 0, view: 'smile' };
  const dates = () => Object.keys(S[st.u]).sort();
  st.i = dates().length - 1;
  const k = kpis([]);
  const dateLabel = h('span', { class: 'mono' });
  const sD = slider({ label: 'Date', min: 0, max: dates().length - 1, value: st.i, fmt: (v) => dates()[v], onInput: (v) => { st.i = v; upd(); } });
  const ctrl = h('div', { class: 'controls row' },
    seg({ label: 'Underlying', options: IDX, value: st.u, onChange: (v) => { st.u = v; sD.input.max = dates().length - 1; if (st.i > dates().length - 1) st.i = dates().length - 1; sD.set(st.i, true); upd(); } }),
    seg({ label: 'View', options: [['smile', 'Smiles'], ['3d', '3D surface']], value: st.view, onChange: (v) => { st.view = v; upd(); } }),
    sD,
    h('div', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Jump to')), h('div', { class: 'row-flex' },
      button('COVID crash', () => jump('2020-03')), button('Latest', () => { sD.set(dates().length - 1); }))),
  );
  function jump(p) { const i = dates().findIndex((d) => d.startsWith(p)); if (i >= 0) sD.set(i); }
  const p0 = panel({ title: 'NSE implied volatility, 2015–2026', badge: 'real', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Implied volatilities from NSE end-of-day option prices (out-of-the-money quotes, forward from put–call parity, RBI repo discounting), one date every six weeks. k = log(strike / forward). Rough volatility predicts that the at-the-money skew falls like T<sup>H−½</sup>, so the slope of log skew against log maturity gives an <b>options-implied H</b>, computed live for the chosen date.' }), ctrl);
  const p1 = panel({ title: 'Smile by expiry', badge: 'real', span: 8 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'ATM skew term structure', sub: 'log–log', badge: 'live', span: 4 });
  const c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'Rough Heston vs Heston fit error', sub: 'RMSE of implied vol, calibrated weekly', badge: 'real', span: 7 });
  const c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Calibrated H and correlation ρ', badge: 'real', span: 5 });
  const c4 = chartBox(); p4.body.append(c4);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el, p4.el)));

  function slices(o) {
    const m = new Map();
    o.T.forEach((T, j) => { if (!m.has(T)) m.set(T, { k: [], iv: [] }); m.get(T).k.push(o.k[j]); m.get(T).iv.push(o.iv[j]); });
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }
  function upd() {
    const d = dates()[st.i];
    const o = S[st.u][d];
    const sl = slices(o).filter(([, s]) => s.k.length >= 4);
    const pal = C.c;
    if (st.view === 'smile') {
      draw(c1, sl.slice(0, 8).map(([T, s], i) => line(s.k, s.iv.map((v) => v * 100), `${T} days`, pal[i % 8], { mode: 'lines+markers', marker: { size: 4 }, line: { width: 1.6, color: pal[i % 8] }, hovertemplate: `${T}d · k %{x:.3f}<br>IV %{y:.1f}%<extra></extra>` })),
        { xaxis: { title: { text: 'log-moneyness k = ln(K/F)' } }, yaxis: { title: { text: 'implied vol, %' } } });
    } else {
      const grid = M.range(29, -0.14, 0.01);
      const z = sl.map(([, s]) => grid.map((g) => {
        if (g < s.k[0] || g > s.k.at(-1)) return null;
        for (let j = 1; j < s.k.length; j++) if (s.k[j] >= g) { const w = (g - s.k[j - 1]) / (s.k[j] - s.k[j - 1] || 1); return 100 * (s.iv[j - 1] + w * (s.iv[j] - s.iv[j - 1])); }
        return null;
      }));
      draw(c1, [{ type: 'surface', x: grid, y: sl.map(([T]) => T), z, colorscale: [[0, '#0f4a96'], [0.5, '#338ced'], [1, '#f0a020']], showscale: false, contours: { z: { show: true, usecolormap: true, width: 1, project: { z: false } } }, hovertemplate: 'k %{x:.2f}<br>T %{y}d<br>IV %{z:.1f}%<extra></extra>' }],
        { scene: { xaxis: { title: { text: 'k' } }, yaxis: { title: { text: 'days' } }, zaxis: { title: { text: 'IV %' } }, camera: { eye: { x: 1.6, y: -1.5, z: 0.7 } } }, margin: { l: 0, r: 0, t: 0, b: 0 } });
    }
    // ATM skew
    const pts = [];
    for (const [T, s] of sl) {
      const xs = [], ys = [];
      s.k.forEach((kk, j) => { if (Math.abs(kk) <= 0.06) { xs.push(kk); ys.push(s.iv[j]); } });
      if (xs.length >= 4 && T >= 5) { const f = M.linfit(xs, ys); if (f.b < 0) pts.push({ T: T / 365, skew: -f.b, atm: f.a }); }
    }
    let Himp = NaN, fit = null;
    if (pts.length >= 3) { fit = M.linfit(pts.map((p) => Math.log(p.T)), pts.map((p) => Math.log(p.skew))); Himp = fit.b + 0.5; }
    const tg = pts.length ? M.range(30, Math.log(pts[0].T), (Math.log(pts.at(-1).T) - Math.log(pts[0].T)) / 29).map(Math.exp) : [];
    draw(c2, [
      dots(pts.map((p) => p.T * 365), pts.map((p) => p.skew), 'ATM skew |∂σ/∂k|', C.c[0]),
      ...(fit ? [line(tg.map((x) => x * 365), tg.map((x) => Math.exp(fit.a + fit.b * Math.log(x))), `fit: slope ${fit.b.toFixed(2)}`, C.c[1], { line: { dash: 'dash', color: C.c[1], width: 2 } })] : []),
    ], { xaxis: { type: 'log', title: { text: 'days to expiry' } }, yaxis: { type: 'log', title: { text: 'ATM skew' } }, legend: { y: 1.15 } });
    const atm = pts.length ? pts[0].atm : NaN;
    const calRow = CAL.filter((r) => r.underlying === st.u && r.date <= d).sort((a, b) => (a.date < b.date ? 1 : -1));
    const rc = calRow.find((r) => r.variant === 'rough_const'), hs = calRow.find((r) => r.variant === 'heston');
    k.update([
      { l: 'Date', v: d, d: `forward ${o.F.toLocaleString('en-IN')}` },
      { l: 'Shortest-expiry ATM vol', v: isFinite(atm) ? pct(atm, 1) : '–' },
      { l: 'Options-implied H (this date)', v: isFinite(Himp) ? fmt(Himp, 3) : '–', tone: 'acc', d: `${pts.length} expiries; project average ${PAPER_H[st.u].skew}` },
      { l: 'Rough Heston H (nearest calibration)', v: rc ? fmt(rc.H, 3) : '–', d: rc ? rc.date : '' },
      { l: 'Fit error, rough vs Heston', v: rc && hs ? `${(rc.rmse_iv * 1e4).toFixed(0)} / ${(hs.rmse_iv * 1e4).toFixed(0)} bp` : '–' },
    ]);
  }
  const cr = CAL.filter((r) => r.underlying === st.u);
  const byV = (v) => cr.filter((r) => r.variant === v).sort((a, b) => (a.date < b.date ? -1 : 1));
  const drawCal = () => {
    const rcs = (u, v) => CAL.filter((r) => r.underlying === u && r.variant === v).sort((a, b) => (a.date < b.date ? -1 : 1));
    draw(c3, [
      line(rcs(st.u, 'heston').map((r) => r.date), rcs(st.u, 'heston').map((r) => r.rmse_iv * 1e4), 'Heston', C.c[1], { mode: 'lines+markers', marker: { size: 4 } }),
      line(rcs(st.u, 'rough_const').map((r) => r.date), rcs(st.u, 'rough_const').map((r) => r.rmse_iv * 1e4), 'Rough Heston', C.c[0], { mode: 'lines+markers', marker: { size: 4 } }),
    ], { yaxis: { title: { text: 'RMSE, basis points of vol' } }, xaxis: { type: 'date' }, hovermode: 'x unified' });
    const rr = rcs(st.u, 'rough_const');
    draw(c4, [
      line(rr.map((r) => r.date), rr.map((r) => r.H), 'H (rough Heston)', C.c[0], { mode: 'lines+markers', marker: { size: 4 } }),
      line(rr.map((r) => r.date), rr.map((r) => r.rho), 'ρ (spot–vol correlation)', C.c[4], { mode: 'lines+markers', marker: { size: 4 } }),
    ], { xaxis: { type: 'date' }, hovermode: 'x unified', shapes: [hline(0, C.faint)] });
  };
  void byV;
  upd(); drawCal();
}

// ------------------------------------------------------------------ 6. Vol targeting (live backtest)
async function target(root) {
  const [d, t] = await Promise.all([load('vol_series'), load('vol_tables')]);
  const C = colors();
  const st = { idx: 'NIFTY50', model: 'har', lam: 0.94, tv: 0.15, lev: 1.5, cost: 5, from: 2015 };
  const k = kpis([]);
  const ctrl = h('div', { class: 'controls row' },
    seg({ label: 'Index', options: IDX, value: st.idx, onChange: (v) => { st.idx = v; upd(); } }),
    seg({ label: 'Volatility forecast', options: [['ewma', 'EWMA'], ['har', 'HAR-log on range'], ['vix', 'India VIX']], value: st.model, onChange: (v) => { st.model = v; upd(); } }),
    slider({ label: 'EWMA decay λ', min: 0.8, max: 0.99, step: 0.005, value: st.lam, fmt: (v) => v.toFixed(3), onInput: (v) => { st.lam = v; upd(); } }),
    slider({ label: 'Target volatility', min: 0.05, max: 0.3, step: 0.01, value: st.tv, fmt: (v) => pct(v, 0), onInput: (v) => { st.tv = v; upd(); } }),
    slider({ label: 'Maximum leverage', min: 1, max: 3, step: 0.1, value: st.lev, fmt: (v) => v.toFixed(1) + 'x', onInput: (v) => { st.lev = v; upd(); } }),
    slider({ label: 'Trading cost', min: 0, max: 30, value: st.cost, fmt: (v) => v + ' bp', onInput: (v) => { st.cost = v; upd(); } }),
  );
  const p0 = panel({ title: 'Volatility-targeting backtest', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Hold w<sub>t</sub> = min(target vol ÷ forecast vol, max leverage) of the index each day, then pay the cost on the change in weight. Forecasts use only data up to the previous close. HAR-log is refitted every 250 days on all past data and scaled so that its average matches squared returns over the past 500 days, as in the project. Close-to-close returns, no dividends, no cash interest.' }), ctrl);
  const p1 = panel({ title: 'Growth of Rs 100', sub: 'log scale', badge: 'live', span: 8 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Drawdown', badge: 'live', span: 4 });
  const c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'Forecast vs realised volatility', sub: 'annualised, 21-day realised', badge: 'live', span: 7 });
  const c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Project results, 2015–2026', sub: 'the project\'s models, including M7', badge: 'real', span: 5 });
  const port = rows(t.portfolio);
  const pBox = h('div'); p4.body.append(pBox);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el, p4.el)));

  const vix = new Map(d.VIX.date.map((x, i) => [x, d.VIX.v[i]]));
  function forecasts(s) {
    const n = s.c.length, r = new Array(n).fill(NaN), pk = new Array(n).fill(NaN);
    for (let i = 1; i < n; i++) r[i] = Math.log(s.c[i] / s.c[i - 1]);
    for (let i = 0; i < n; i++) { const x = Math.log(s.h[i] / s.l[i]); pk[i] = x > 0 ? (x * x) / (4 * Math.log(2)) : NaN; }
    const f = new Array(n).fill(NaN); // forecast of variance for day i made at close i-1
    if (st.model === 'ewma') {
      let v = 0.0001;
      for (let i = 1; i < n; i++) { f[i] = v; if (isFinite(r[i])) v = st.lam * v + (1 - st.lam) * r[i] * r[i]; }
    } else if (st.model === 'vix') {
      for (let i = 1; i < n; i++) { const x = vix.get(s.date[i - 1]); f[i] = x ? (x / 100) ** 2 / 252 : NaN; }
    } else {
      const lp = pk.map((v) => (v > 0 ? Math.log(v) : NaN));
      const feat = (i) => {
        if (i < 22) return null;
        let w = 0, m = 0, cw = 0, cm = 0;
        for (let j = i - 4; j <= i; j++) if (isFinite(lp[j])) { w += lp[j]; cw++; }
        for (let j = i - 21; j <= i; j++) if (isFinite(lp[j])) { m += lp[j]; cm++; }
        if (!isFinite(lp[i]) || !cw || !cm) return null;
        return [1, lp[i], w / cw, m / cm];
      };
      let beta = null, s2 = 0, nextFit = 500;
      for (let i = 23; i < n; i++) {
        if (i >= nextFit) {
          const X = [], y = [];
          for (let j = 22; j < i - 1; j++) { const x = feat(j); if (x && isFinite(lp[j + 1])) { X.push(x); y.push(lp[j + 1]); } }
          beta = M.ols(X, y);
          let e = 0; for (let j = 0; j < X.length; j++) { const p = X[j].reduce((a, v, q) => a + v * beta[q], 0); e += (y[j] - p) ** 2; }
          s2 = e / X.length; nextFit += 250;
        }
        if (!beta) continue;
        const x = feat(i - 1); if (!x) continue;
        f[i] = Math.exp(x.reduce((a, v, q) => a + v * beta[q], 0) + 0.5 * s2);
      }
      // causal scale: realised squared return / forecast, trailing 500 days
      const sc = f.slice();
      for (let i = 1; i < n; i++) {
        if (!isFinite(f[i])) continue;
        let a = 0, b = 0, c = 0;
        for (let j = Math.max(1, i - 500); j < i; j++) if (isFinite(f[j]) && isFinite(r[j])) { a += r[j] * r[j]; b += f[j]; c++; }
        sc[i] = c > 100 ? f[i] * (a / b) : NaN;
      }
      return { r, f: sc };
    }
    return { r, f };
  }
  function stats(ret, w) {
    const n = ret.length; const mu = M.mean(ret), sd = M.std(ret);
    let eq = 1, peak = 1, mdd = 0;
    for (const x of ret) { eq *= Math.exp(x); peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); }
    const years = n / 252;
    return { cagr: Math.pow(eq, 1 / years) - 1, vol: sd * Math.sqrt(252), sharpe: (mu * 252) / (sd * Math.sqrt(252)), mdd, avgw: w ? M.mean(w) : 1 };
  }
  function upd() {
    const s = d[st.idx];
    const { r, f } = forecasts(s);
    const dates = [], rb = [], rs = [], ws = [], fv = [];
    let wPrev = 0, turn = 0;
    for (let i = 1; i < s.c.length; i++) {
      if (+s.date[i].slice(0, 4) < st.from || !isFinite(r[i]) || !isFinite(f[i]) || f[i] <= 0) continue;
      const fvol = Math.sqrt(f[i] * 252);
      const w = Math.min(st.tv / fvol, st.lev);
      const cost = (Math.abs(w - wPrev) * st.cost) / 1e4;
      turn += Math.abs(w - wPrev);
      wPrev = w;
      dates.push(s.date[i]); rb.push(r[i]); rs.push(Math.log(1 + w * (Math.exp(r[i]) - 1) - cost)); ws.push(w); fv.push(fvol * 100);
    }
    const A = stats(rb), B = stats(rs, ws);
    const years = dates.length / 252;
    k.update([
      { l: 'Return a year, strategy', v: pct(B.cagr, 1), d: `buy & hold ${pct(A.cagr, 1)}` },
      { l: 'Volatility, strategy', v: pct(B.vol, 1), d: `target ${pct(st.tv, 0)}; index ${pct(A.vol, 1)}` },
      { l: 'Sharpe (no risk-free)', v: fmt(B.sharpe, 2), tone: B.sharpe > A.sharpe ? 'pos' : 'neg', d: `buy & hold ${fmt(A.sharpe, 2)}` },
      { l: 'Max drawdown', v: pct(B.mdd, 1), tone: B.mdd > A.mdd ? 'pos' : 'neg', d: `buy & hold ${pct(A.mdd, 1)}` },
      { l: 'Average weight', v: fmt(B.avgw, 2) + 'x', d: `turnover ${fmt(turn / years, 1)}x a year` },
    ]);
    const cum = (a) => { let e = 100; return a.map((x) => (e *= Math.exp(x))); };
    const ea = cum(rb), eb = cum(rs);
    draw(c1, [line(dates, ea, 'Buy & hold', C.c[3], { line: { color: C.c[3], width: 1.6 } }), line(dates, eb, 'Vol target', C.c[0], { line: { color: C.c[0], width: 1.8 } })],
      { yaxis: { type: 'log', title: { text: 'Rs' } }, xaxis: { type: 'date' }, hovermode: 'x unified' });
    const dd = (e) => { let p = -Infinity; return e.map((v) => { p = Math.max(p, v); return (v / p - 1) * 100; }); };
    draw(c2, [line(dates, dd(ea), 'Buy & hold', C.c[3], { fill: 'tozeroy', fillcolor: withAlpha(C.c[3], 0.12), line: { width: 1.2, color: C.c[3] } }), line(dates, dd(eb), 'Vol target', C.c[0], { fill: 'tozeroy', fillcolor: withAlpha(C.c[0], 0.15), line: { width: 1.2, color: C.c[0] } })],
      { yaxis: { title: { text: '% below peak' } }, xaxis: { type: 'date' }, hovermode: 'x unified' });
    const rv = rb.map((_, i) => { const a = Math.max(0, i - 20); let q = 0; for (let j = a; j <= i; j++) q += rb[j] ** 2; return Math.sqrt((q / (i - a + 1)) * 252) * 100; });
    draw(c3, [thin(dates, rv, '21-day realised', withAlpha(C.c[3], 0.8)), line(dates, fv, 'Forecast', C.c[0], { line: { width: 1.4, color: C.c[0] } })],
      { yaxis: { title: { text: '% a year' } }, xaxis: { type: 'date' }, hovermode: 'x unified' });
    pBox.innerHTML = '';
    pBox.append(table({
      columns: [
        { key: 'strategy', label: 'Strategy' },
        { key: 'Sharpe', label: 'Sharpe', num: true, fmt: (v) => v.toFixed(2) },
        { key: 'ann_ret', label: 'Return %', num: true, fmt: (v) => v.toFixed(1) },
        { key: 'ann_vol', label: 'Vol %', num: true, fmt: (v) => v.toFixed(1) },
        { key: 'max_dd', label: 'Max DD %', num: true, fmt: (v) => v.toFixed(1) },
      ], rows: port.filter((r) => r.index === st.idx && !r.strategy.startsWith('var-managed')), maxHeight: 330,
    }), h('p', { class: 'desc', style: { marginTop: '8px' } }, 'Volatility targeting with M7 cuts the worst drawdown from 38% to 24% (NIFTY) and 48% to 24% (Bank Nifty). The Sharpe gain over HAR-X is not significant, which the paper states.'));
  }
  upd();
}

// ------------------------------------------------------------------ 7. Event days
async function events(root) {
  const t = await load('vol_tables');
  const C = colors();
  const ID = rows(t.intraday), EV = rows(t.events);
  const st = { idx: 'NIFTY50' };
  const k = kpis([]);
  const ctrl = seg({ options: IDX, value: st.idx, onChange: (v) => { st.idx = v; upd(); } });
  const p0 = panel({ title: 'Scheduled news and the Indian calendar', badge: 'real', span: 12, actions: [ctrl] });
  p0.body.append(h('p', { class: 'desc', html: 'The state-space model lets calendar days shift both the level of volatility and the noise of its measurement. The multipliers below are exp(coefficient) from the full model. Intraday ratios use 5-minute data from 2015 to 2026: volatility in each window divided by the same window on ordinary days, with 95% bands.' }));
  const p1 = panel({ title: 'RBI policy days, minutes around the announcement', badge: 'real', span: 6 });
  const c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'Big overnight gap, through the day', badge: 'real', span: 6 });
  const c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'Day effects in the model', badge: 'real', span: 6 });
  const c3 = chartBox('short'); p3.body.append(c3);
  const p4 = panel({ title: 'Reading', span: 6 });
  p4.body.append(read(
    '<b>Budget and election days:</b> volatility about 2.2 times normal (z ≈ 7), and the range is noisier too. Only 22 such days, so the memory of these shocks is not identified.',
    '<b>RBI days:</b> quieter than usual in the hour before, then 4.8x (NIFTY) and 9x (Bank Nifty) in the first 15 minutes, back to normal after about 2 hours. Confirmed against placebo days (p < 0.001).',
    '<b>FOMC days:</b> no extra effect on the day itself in India.',
    '<b>Expiry days:</b> no effect on volatility, before or after SEBI\'s November 2024 change to weekly expiries.',
    '<b>Big gaps:</b> 2.3x to 2.7x in the first 15 minutes and still about 1.5x at the close.',
  ));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el, p4.el)));
  function errBars(list, color, name) {
    return {
      type: 'scatter', mode: 'lines+markers', name, x: list.map((r) => r.window), y: list.map((r) => r.ratio),
      line: { color, width: 2 }, marker: { size: 7, color },
      error_y: { type: 'data', symmetric: false, array: list.map((r) => r.hi - r.ratio), arrayminus: list.map((r) => r.ratio - r.lo), color: withAlpha(color, 0.5), thickness: 1.2, width: 3 },
      hovertemplate: '%{x}<br>ratio %{y:.2f}<extra></extra>',
    };
  }
  function upd() {
    const rbi = ID.filter((r) => r.index === st.idx && r.event === 'RBI announcement');
    const order = ['-60 to -30', '-30 to 0', '0 to 15', '15 to 30', '30 to 60', '60 to 120', '120 to 240'];
    rbi.sort((a, b) => order.indexOf(a.window) - order.indexOf(b.window));
    draw(c1, [errBars(rbi, C.c[0], 'RBI')], { xaxis: { title: { text: 'minutes from announcement' }, type: 'category' }, yaxis: { title: { text: 'vol ÷ normal' } }, shapes: [hline(1, C.faint)], showlegend: false });
    const gap = ID.filter((r) => r.index === st.idx && r.event === 'big overnight gap');
    draw(c2, [errBars(gap, C.c[1], 'gap')], { xaxis: { title: { text: 'time of day' }, type: 'category' }, yaxis: { title: { text: 'vol ÷ normal' } }, shapes: [hline(1, C.faint)], showlegend: false });
    const ev = EV.filter((r) => r.index === st.idx && r.parameter.startsWith('d_'));
    const lab = { d_MAJOR: 'Budget / election', d_RBI: 'RBI policy', d_FOMC: 'FOMC', d_EXPIRY: 'F&O expiry' };
    const mult = ev.map((r) => Math.exp(r['full model']));
    draw(c3, [{ type: 'bar', orientation: 'h', y: ev.map((r) => lab[r.parameter] || r.parameter), x: mult, marker: { color: ev.map((r) => (Math.abs(r.z) > 2 ? C.c[0] : withAlpha(C.c[0], 0.35))) }, text: mult.map((v, i) => `${v.toFixed(2)}x (z ${ev[i].z.toFixed(1)})`), textposition: 'outside', cliponaxis: false, textfont: { size: 10.5, color: C.text2 }, hovertemplate: '%{y}: %{x:.2f}x<extra></extra>' }],
      { margin: { l: 120, r: 80 }, xaxis: { title: { text: 'volatility multiplier' }, range: [0.8, Math.max(...mult) * 1.25] }, shapes: [vline(1, C.faint)], showlegend: false });
    const first = rbi.find((r) => r.window === '0 to 15'), g1 = gap.find((r) => r.window === '09:15-09:30');
    const maj = ev.find((r) => r.parameter === 'd_MAJOR');
    k.update([
      { l: 'RBI, first 15 minutes', v: first ? fmt(first.ratio, 1) + 'x' : '–', tone: 'acc', d: first ? `n = ${first.n} days` : '' },
      { l: 'Gap day, first 15 minutes', v: g1 ? fmt(g1.ratio, 1) + 'x' : '–', d: g1 ? `n = ${g1.n} days` : '' },
      { l: 'Budget / election day', v: maj ? fmt(Math.exp(maj['full model']), 2) + 'x' : '–', d: maj ? `z = ${maj.z.toFixed(1)}` : '' },
    ]);
  }
  upd();
}
