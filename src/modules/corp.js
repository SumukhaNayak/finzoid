// Corporate Finance: a general valuation engine built from the Sun Pharma–Organon and Deepak Nitrite projects,
// plus advanced valuation methods, an M&A lab, capital budgeting with real options, and the original case files.
import { h, panel, chartBox, kpis, slider, seg, select, check, button, table, read, debounce, downloadCSV, numInput, idle } from '../lib/ui.js';
import { draw, colors, line, thin, dots, bars, vline, hline, withAlpha } from '../lib/chart.js';
import { load, rows } from '../lib/data.js';
import * as M from '../lib/math.js';
import * as V from '../lib/valuation.js';
import { fmt, pct, spct, int, rs, x as xf } from '../lib/format.js';

export const meta = {
  title: 'Corporate Finance',
  sub: 'Value any company, test what its price assumes, price a deal, appraise a project and its real options.',
  tabs: [['engine', 'Valuation engine'], ['advanced', 'Advanced methods'], ['ma', 'M&A lab'], ['capex', 'Capex & real options'], ['cases', 'Case files']],
};

export async function render(root, tab) {
  return { engine, advanced, ma, capex, cases }[tab](root);
}

// ------------------------------------------------------------------ presets
const PRESETS = {
  deepak: {
    label: 'Deepak Nitrite (Dec 2026)', unit: 'Rs crore', perShare: 'Rs',
    note: 'Inputs from the Deepak Nitrite workbook (price, shares, net debt, plant cost, spending plan, 12% discount rate, 5% growth, 25.2% tax). The workbook values each segment separately; this general model uses one margin for the existing business (14% EBITDA), chosen so the base case lands near the workbook\'s Rs 794. The plant earns 15% of its Rs 11,700 crore cost at full use, reached in steps of 30% and 70%. Reverse DCF on "plant return" gives 29%, against 28.3% in the workbook.',
    p: { name: 'Deepak Nitrite', revenue: 7954, years: 10, fadeYears: 5, g1: 0.08, g5: 0.07, gT: 0.05, m1: 0.14, m5: 0.14, da: 0.036, capex: 0.041, nwc: 0.15, tax: 0.252,
      rf: 0.0741, beta: 1.0478, erp: 0.0708, kd: 0.085, dv: 0.2, waccOverride: 0.12, tvMethod: 'gordon', ronic: 0.15, exitMultiple: 12, midYear: false,
      netDebt: 1657, minority: 32, nonOp: 0, shares: 13.639, price: 1646.6, interest: 70, investedCapital: 4800,
      projCapex: '0,0,0', projSunk: 0, projStart: 4, projRamp: '0.3,0.7', projReturn: 0.15, projOn: true, projCapexReal: '850,2300,2500,2750', projSunkReal: 3300 },
  },
  sun: {
    label: 'Sun Pharma standalone (FY26)', unit: 'Rs crore', perShare: 'Rs',
    note: 'FY26 numbers from the Sun–Organon workbook: revenue Rs 58,462 crore, operating margin 28.2%, D&A 5.0% and capex 6.0% of revenue, tax 24%, growth 10% falling to 8%, cash and investments Rs 34,494 crore against borrowings Rs 4,627 crore, price Rs 2,171. Beta 0.67 is the project\'s estimate against NIFTY. Sun trades far above this DCF: use the Reverse DCF view to see what the price assumes.',
    p: { name: 'Sun Pharma', revenue: 58462, years: 10, fadeYears: 5, g1: 0.10, g5: 0.08, gT: 0.05, m1: 0.2823, m5: 0.28, da: 0.0503, capex: 0.0601, nwc: 0.2, tax: 0.24,
      rf: 0.0741, beta: 0.67, erp: 0.0708, kd: 0.075, dv: 0.02, waccOverride: 0, tvMethod: 'driver', ronic: 0.25, exitMultiple: 22, midYear: true,
      netDebt: -29866.5, minority: 0, nonOp: 0, shares: 239.93, price: 2171, interest: 339, investedCapital: 52000, projOn: false, projCapex: '', projSunk: 0, projStart: 1, projRamp: '', projReturn: 0 },
  },
  generic: {
    label: 'Template: Indian mid-cap', unit: 'Rs crore', perShare: 'Rs',
    note: 'A neutral template with round numbers. Replace every input with the company you want to value.',
    p: { name: 'My company', revenue: 5000, years: 10, fadeYears: 5, g1: 0.15, g5: 0.10, gT: 0.05, m1: 0.18, m5: 0.20, da: 0.04, capex: 0.06, nwc: 0.15, tax: 0.25,
      rf: 0.0725, beta: 1.0, erp: 0.07, kd: 0.09, dv: 0.15, waccOverride: 0, tvMethod: 'gordon', ronic: 0.15, exitMultiple: 14, midYear: true,
      netDebt: 800, minority: 0, nonOp: 0, shares: 10, price: 1200, interest: 75, investedCapital: 3500, projOn: false, projCapex: '', projSunk: 0, projStart: 1, projRamp: '', projReturn: 0 },
  },
};
function effective(P) {
  // the growth project is switched on or off without losing its inputs
  return P.projOn ? { ...P, projCapex: P.projCapexReal ?? P.projCapex, projSunk: P.projSunkReal ?? P.projSunk } : { ...P, projCapex: '', projSunk: 0, projReturn: 0 };
}
function loadState() {
  try { const s = JSON.parse(localStorage.getItem('fz-corp') || 'null'); if (s && s.p) return s; } catch (e) { /* ignore */ }
  return { preset: 'deepak', p: { ...PRESETS.deepak.p } };
}
function saveState(s) { try { localStorage.setItem('fz-corp', JSON.stringify(s)); } catch (e) { /* ignore */ } }

// ------------------------------------------------------------------ 1. Valuation engine
async function engine(root) {
  const C = colors();
  const S = loadState();
  let P = S.p;
  const k = kpis([]);
  const inputs = h('div', { class: 'stack', style: { gap: '10px' } });
  const presetSel = select({ label: 'Preset', options: Object.entries(PRESETS).map(([k2, v]) => [k2, v.label]), value: S.preset, onChange: (v) => { S.preset = v; P = S.p = { ...PRESETS[v].p }; buildInputs(); recompute(); } });
  const noteBox = h('p', { class: 'desc' });
  const pIn = panel({ title: 'Assumptions', span: 4, actions: [button('Share link', () => shareLink(), 'sm')] });
  pIn.body.append(presetSel, noteBox, inputs);
  pIn.el.style.alignSelf = 'start';
  const view = { cur: 'val' };
  const viewSeg = seg({ options: [['val', 'Valuation'], ['rev', 'Reverse DCF'], ['sens', 'Sensitivity'], ['mc', 'Monte Carlo'], ['diag', 'Diagnostics']], value: view.cur, onChange: (v) => { view.cur = v; recompute(); } });
  const out = h('div', { class: 'stack' });
  const right = h('div', { class: 's8 stack', style: { alignSelf: 'start' } }, h('div', { class: 'row-flex' }, viewSeg, h('span', { class: 'spacer' }), h('span', { class: 'badge live' }, 'Live model')), out);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pIn.el, right),
    h('p', { class: 'desc' }, 'Methods: free cash flow to the firm (Damodaran, 2012), value-driver terminal value g/RONIC (Koller, Goedhart and Wessels, McKinsey Valuation), reverse DCF or expectations investing (Rappaport and Mauboussin, 2001), Monte Carlo valuation. Implementation and the two original case studies: Sumukha K Nayak.')));

  // Shareable state through the URL
  function shareLink() {
    const enc = btoa(unescape(encodeURIComponent(JSON.stringify(P))));
    const url = `${location.origin}${location.pathname}#/corp/engine?s=${enc}`;
    navigator.clipboard?.writeText(url);
    alert('Link with these assumptions copied to the clipboard.');
  }
  try {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    if (q.get('s')) { P = S.p = JSON.parse(decodeURIComponent(escape(atob(q.get('s'))))); S.preset = 'generic'; }
  } catch (e) { /* ignore bad link */ }

  function field(key, label, kind, o = {}) {
    if (kind === 'pct') return slider({ label, min: o.min ?? 0, max: o.max ?? 0.5, step: o.step ?? 0.0025, value: P[key], fmt: (v) => pct(v, 1), onInput: (v) => { P[key] = v; recompute(); } });
    if (kind === 'num') return numInput({ label, value: P[key], suffix: o.suffix, onChange: (v) => { P[key] = v; recompute(); } });
    if (kind === 'x') return slider({ label, min: o.min, max: o.max, step: o.step ?? 0.01, value: P[key], fmt: (v) => v.toFixed(2), onInput: (v) => { P[key] = v; recompute(); } });
    if (kind === 'text') { const i = h('input', { type: 'text', value: P[key] ?? '' }); i.addEventListener('change', () => { P[key] = i.value; recompute(); }); return h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, label), o.suffix ? h('span', { class: 'faint' }, o.suffix) : null), i); }
    return null;
  }
  const sec = (t) => h('div', { class: 'nav-label', style: { padding: '6px 0 0' } }, t);
  function buildInputs() {
    const pr = PRESETS[S.preset] || PRESETS.generic;
    noteBox.innerHTML = pr.note;
    inputs.innerHTML = '';
    const u = pr.unit;
    inputs.append(
      sec('Business'),
      field('revenue', 'Revenue, last year', 'num', { suffix: u }),
      field('g1', 'Revenue growth, year 1', 'pct', { min: -0.2, max: 0.6 }),
      field('g5', 'Revenue growth, year 5', 'pct', { min: -0.1, max: 0.4 }),
      field('m1', 'EBITDA margin, year 1', 'pct', { min: 0, max: 0.6 }),
      field('m5', 'EBITDA margin, year 5 on', 'pct', { min: 0, max: 0.6 }),
      sec('Reinvestment and tax'),
      field('da', 'Depreciation, % of revenue', 'pct', { max: 0.2 }),
      field('capex', 'Capex, % of revenue', 'pct', { max: 0.3 }),
      field('nwc', 'Working capital per Rs of new sales', 'pct', { max: 0.6 }),
      field('tax', 'Tax rate', 'pct', { max: 0.4 }),
      sec('Cost of capital (CAPM)'),
      field('rf', 'Risk-free rate', 'pct', { max: 0.12, step: 0.0005 }),
      field('beta', 'Beta', 'x', { min: 0.2, max: 2.5 }),
      field('erp', 'Equity risk premium', 'pct', { max: 0.12, step: 0.0005 }),
      field('kd', 'Pre-tax cost of debt', 'pct', { max: 0.16, step: 0.0005 }),
      field('dv', 'Debt / (debt + equity)', 'pct', { max: 0.8 }),
      field('waccOverride', 'Override discount rate (0 = use CAPM)', 'pct', { max: 0.2, step: 0.0005 }),
      sec('Terminal value'),
      select({ label: 'Method', options: [['gordon', 'Gordon growth on FCF'], ['driver', 'Value driver: g / RONIC'], ['multiple', 'Exit EV/EBITDA multiple']], value: P.tvMethod, onChange: (v) => { P.tvMethod = v; recompute(); } }),
      field('gT', 'Long-run growth', 'pct', { min: -0.02, max: 0.1, step: 0.0025 }),
      field('ronic', 'Return on new capital (value driver)', 'pct', { min: 0.02, max: 0.6 }),
      field('exitMultiple', 'Exit multiple', 'x', { min: 3, max: 40, step: 0.5 }),
      check({ label: 'Mid-year discounting', value: P.midYear, onChange: (v) => { P.midYear = v; recompute(); } }),
      sec('Growth project (new plant, optional)'),
      check({ label: 'Include a separate growth project', value: !!P.projOn, onChange: (v) => { P.projOn = v; recompute(); } }),
      field('projCapexReal', 'Project spending by year', 'text', { suffix: 'comma list' }),
      field('projSunkReal', 'Already spent (counts in cost, not in cash flow)', 'num', { suffix: u }),
      field('projStart', 'First year with project profit', 'num'),
      field('projRamp', 'Ramp-up share of full profit', 'text', { suffix: 'comma list' }),
      field('projReturn', 'Project EBIT / total cost at full use', 'pct', { max: 0.6 }),
      sec('Balance sheet and market'),
      field('netDebt', 'Net debt (negative = net cash)', 'num', { suffix: u }),
      field('minority', 'Minority interest', 'num', { suffix: u }),
      field('shares', 'Shares outstanding', 'num', { suffix: 'crore' }),
      field('price', 'Share price', 'num', { suffix: 'Rs' }),
      field('interest', 'Interest expense', 'num', { suffix: u }),
      field('investedCapital', 'Invested capital (for ROIC)', 'num', { suffix: u }),
    );
  }

  const recompute = debounce(() => {
    saveState(S);
    const E = effective(P);
    const r = V.dcf(E);
    const w = V.wacc(E);
    k.update([
      { l: 'Value per share', v: rs(r.perShare), tone: 'acc', d: `price ${rs(P.price)}` },
      { l: 'Upside / downside', v: spct(r.upside, 1), tone: r.upside >= 0 ? 'pos' : 'neg' },
      { l: 'Enterprise value', v: int(r.ev), d: `market EV ${int(r.marketEV)}` },
      { l: 'Discount rate', v: pct(r.W, 2), d: `cost of equity ${pct(w.ke, 2)}` },
      { l: 'Terminal value share', v: pct(r.tvShare, 0), tone: r.tvShare > 0.8 ? 'neg' : '' },
      { l: 'Implied EV / EBITDA', v: xf(r.ev / (P.revenue * P.m1), 1), d: `market ${xf(r.marketEV / (P.revenue * P.m1), 1)}` },
    ]);
    out.innerHTML = '';
    ({ val: viewValuation, rev: viewReverse, sens: viewSens, mc: viewMC, diag: viewDiag })[view.cur](E, r);
  }, 60);

  function viewValuation(E, r) {
    const p1 = panel({ title: 'Free cash flow to the firm', sub: 'Rs crore', span: 12 });
    const c1 = chartBox(); p1.body.append(c1);
    const p2 = panel({ title: 'From enterprise value to value per share', span: 12 });
    const c2 = chartBox('short'); p2.body.append(c2);
    const p3 = panel({ title: 'Forecast', span: 12, actions: [button('CSV', () => downloadCSV(`${P.name}_dcf.csv`, r.rows), 'sm')] });
    p3.body.append(table({
      columns: [
        { key: 'year', label: 'Year', num: true }, { key: 'growth', label: 'Growth', num: true, fmt: (v) => pct(v, 1) },
        { key: 'revenue', label: 'Revenue', num: true, fmt: int }, { key: 'margin', label: 'EBITDA %', num: true, fmt: (v) => pct(v, 1) },
        { key: 'ebit', label: 'EBIT', num: true, fmt: int }, { key: 'nopat', label: 'NOPAT', num: true, fmt: int },
        { key: 'capex', label: 'Capex', num: true, fmt: int }, { key: 'dnwc', label: 'Δ NWC', num: true, fmt: int },
        { key: 'fcff', label: 'FCFF', num: true, fmt: int, cls: (v) => (v < 0 ? 'n neg' : 'n') }, { key: 'pv', label: 'PV', num: true, fmt: int },
      ], rows: r.rows, maxHeight: 380,
    }));
    out.append(p1.el, p2.el, p3.el);
    const yrs = r.rows.map((x) => 'Y' + x.year);
    draw(c1, [
      bars(yrs, r.rows.map((x) => x.nopat), 'NOPAT', withAlpha(C.c[0], 0.55)),
      bars(yrs, r.rows.map((x) => -x.capex - x.dnwc + x.da), 'Net reinvestment', withAlpha(C.c[1], 0.7)),
      line(yrs, r.rows.map((x) => x.fcff), 'FCFF', C.accent, { mode: 'lines+markers', marker: { size: 6 } }),
    ], { barmode: 'relative', yaxis: { title: { text: 'Rs crore' } }, hovermode: 'x unified' });
    const steps = [['PV of forecast FCFF', r.pvFCF], ['PV of terminal value', r.pvTV], ['Less net debt', -P.netDebt], ['Less minority', -(P.minority || 0)]];
    draw(c2, [{ type: 'waterfall', orientation: 'h', y: [...steps.map((s) => s[0]), 'Equity value'], x: [...steps.map((s) => s[1]), 0], measure: ['relative', 'relative', 'relative', 'relative', 'total'],
      connector: { line: { color: C.line2 } }, increasing: { marker: { color: C.c[0] } }, decreasing: { marker: { color: C.c[1] } }, totals: { marker: { color: C.accent } },
      text: [...steps.map((s) => int(s[1])), int(r.equity)], textposition: 'outside', cliponaxis: false, hovertemplate: '%{y}: %{x:,.0f}<extra></extra>' }],
    { margin: { l: 150, r: 70 }, yaxis: { autorange: 'reversed' }, showlegend: false });
  }

  function viewReverse(E, r) {
    const p1 = panel({ title: `What does ${rs(P.price)} assume?`, span: 12 });
    const cards = h('div', { class: 'kpis' });
    const solves = [];
    const gs = V.solveGrowthShift(E);
    solves.push({ l: 'Revenue growth needed', v: isFinite(gs) ? `${pct(E.g1 + gs, 1)} → ${pct(E.g5 + gs, 1)}` : 'not reachable', d: `you assume ${pct(E.g1, 1)} → ${pct(E.g5, 1)}` });
    const mm = V.solveFor({ ...E }, 'm5', 0, 0.95);
    solves.push({ l: 'Steady EBITDA margin needed', v: isFinite(mm) ? pct(mm, 1) : 'not reachable', d: `you assume ${pct(E.m5, 1)}` });
    const ww = V.solveFor({ ...E, waccOverride: E.waccOverride || r.W }, 'waccOverride', Math.max(E.gT + 0.002, 0.01), 0.4);
    solves.push({ l: 'Discount rate the price implies', v: isFinite(ww) ? pct(ww, 2) : 'not reachable', d: `you use ${pct(r.W, 2)}` });
    if (P.tvMethod !== 'multiple') { const gg = V.solveFor(E, 'gT', -0.05, Math.min(r.W - 0.002, 0.2)); solves.push({ l: 'Long-run growth needed', v: isFinite(gg) ? pct(gg, 2) : 'not reachable', d: `you assume ${pct(E.gT, 2)}` }); }
    if (P.projOn) { const pr = V.solveFor(E, 'projReturn', 0, 2); solves.push({ l: 'Project return needed', v: isFinite(pr) ? pct(pr, 1) : 'not reachable', tone: 'acc', d: `you assume ${pct(E.projReturn, 1)}` }); }
    cards.append(...solves.map((s) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, s.l), h('div', { class: `v ${s.tone || ''}` }, s.v), h('div', { class: 'd' }, s.d))));
    p1.body.append(h('p', { class: 'desc', html: 'Reverse DCF takes the share price as given and solves for one assumption at a time, keeping all others fixed. The question changes from "what is it worth?" to "what must be true?". Judge whether that is believable against the company\'s own history.' }), cards);
    const p2 = panel({ title: 'Value per share as each driver moves', span: 12 });
    const c2 = chartBox('tall'); p2.body.append(c2);
    out.append(p1.el, p2.el);
    const scan = (key, lo, hi, n = 30) => { const xs = M.range(n, lo, (hi - lo) / (n - 1)); return { xs, ys: xs.map((x) => V.dcf({ ...E, [key]: x }).perShare) }; };
    const a = scan('m5', Math.max(0, E.m5 - 0.15), E.m5 + 0.25);
    const b = (() => { const xs = M.range(30, -0.1, 0.3 / 29 * 1.5); return { xs, ys: xs.map((s) => V.dcf({ ...E, g1: E.g1 + s, g5: E.g5 + s }).perShare) }; })();
    const tr = [
      line(a.xs.map((x) => x - E.m5), a.ys, 'Steady margin, change vs yours', C.c[0]),
      line(b.xs, b.ys, 'Growth path, shift vs yours', C.c[2]),
    ];
    if (P.projOn) { const c = scan('projReturn', 0, 0.6); tr.push(line(c.xs.map((x) => x - E.projReturn), c.ys, 'Project return, change vs yours', C.c[1])); }
    draw(c2, tr, { xaxis: { title: { text: 'change from your assumption (percentage points)' }, tickformat: '+.0%' }, yaxis: { title: { text: 'value per share, Rs' } }, shapes: [hline(P.price, C.accent, 'dash'), vline(0, C.faint)],
      annotations: [{ x: 1, xref: 'paper', xanchor: 'right', y: P.price, text: 'market price', showarrow: false, yanchor: 'bottom', font: { color: C.accent, size: 10.5 } }], hovermode: 'x unified' });
  }

  function viewSens(E, r) {
    const p1 = panel({ title: 'Discount rate × long-run growth', sub: 'value per share', span: 6 });
    const c1 = chartBox('tall'); p1.body.append(c1);
    const p2 = panel({ title: 'Steady margin × growth shift', sub: 'value per share', span: 6 });
    const c2 = chartBox('tall'); p2.body.append(c2);
    const p3 = panel({ title: 'Tornado: what moves the value most?', sub: 'each input moved on its own', span: 12 });
    const c3 = chartBox(); p3.body.append(c3);
    out.append(h('div', { class: 'grid' }, p1.el, p2.el), p3.el);
    const W0 = r.W;
    const ws = M.range(9, W0 - 0.02, 0.005), gs = M.range(9, E.gT - 0.02, 0.005);
    const hm = (xs, ys, f) => ys.map((y) => xs.map((x) => f(x, y)));
    const z1 = hm(gs, ws, (g, w) => (w - g > 0.004 ? V.dcf({ ...E, waccOverride: w, gT: g }).perShare : null));
    const ms = M.range(9, E.m5 - 0.06, 0.015), sh = M.range(9, -0.04, 0.01);
    const z2 = hm(sh, ms, (s, m) => V.dcf({ ...E, m5: m, g1: E.g1 + s, g5: E.g5 + s }).perShare);
    const cs = (z) => { const flat = z.flat().filter((v) => v != null); const lo = Math.min(...flat), hi = Math.max(...flat); const mid = Math.min(Math.max((P.price - lo) / (hi - lo || 1), 0.001), 0.999); return { lo, hi, scale: [[0, '#1757ac'], [mid, C.panel2 || '#383838'], [1, '#e76624']] }; };
    const s1 = cs(z1), s2 = cs(z2);
    const txt = (z) => z.map((r2) => r2.map((v) => (v == null ? '' : int(v))));
    draw(c1, [{ type: 'heatmap', x: gs.map((g) => pct(g, 1)), y: ws.map((w) => pct(w, 1)), z: z1, zmin: s1.lo, zmax: s1.hi, colorscale: s1.scale, showscale: false, text: txt(z1), texttemplate: '%{text}', textfont: { size: 10, color: C.text }, hovertemplate: 'WACC %{y} · g %{x}<br>Rs %{z:,.0f}<extra></extra>' }],
      { xaxis: { title: { text: 'long-run growth' }, type: 'category' }, yaxis: { title: { text: 'discount rate' }, type: 'category' } });
    draw(c2, [{ type: 'heatmap', x: sh.map((s) => spct(s, 0)), y: ms.map((m) => pct(m, 1)), z: z2, zmin: s2.lo, zmax: s2.hi, colorscale: s2.scale, showscale: false, text: txt(z2), texttemplate: '%{text}', textfont: { size: 10, color: C.text }, hovertemplate: 'margin %{y} · growth shift %{x}<br>Rs %{z:,.0f}<extra></extra>' }],
      { xaxis: { title: { text: 'growth path shift' }, type: 'category' }, yaxis: { title: { text: 'steady EBITDA margin' }, type: 'category' } });
    const base = r.perShare;
    const tests = [
      ['Discount rate ±1 pt', { waccOverride: W0 - 0.01 }, { waccOverride: W0 + 0.01 }],
      ['Long-run growth ±1 pt', { gT: E.gT + 0.01 }, { gT: E.gT - 0.01 }],
      ['Steady margin ±3 pts', { m5: E.m5 + 0.03 }, { m5: E.m5 - 0.03 }],
      ['Growth path ±3 pts', { g1: E.g1 + 0.03, g5: E.g5 + 0.03 }, { g1: E.g1 - 0.03, g5: E.g5 - 0.03 }],
      ['Capex ±1 pt of revenue', { capex: E.capex - 0.01 }, { capex: E.capex + 0.01 }],
      ['Tax ±3 pts', { tax: E.tax - 0.03 }, { tax: E.tax + 0.03 }],
      ['Working capital ±5 pts', { nwc: Math.max(0, E.nwc - 0.05) }, { nwc: E.nwc + 0.05 }],
    ];
    if (P.projOn) tests.push(['Project return ±5 pts', { projReturn: E.projReturn + 0.05 }, { projReturn: Math.max(0, E.projReturn - 0.05) }]);
    const res = tests.map(([n, up, dn]) => ({ n, up: V.dcf({ ...E, ...up }).perShare - base, dn: V.dcf({ ...E, ...dn }).perShare - base })).sort((a, b) => Math.abs(a.up - a.dn) - Math.abs(b.up - b.dn));
    draw(c3, [
      { type: 'bar', orientation: 'h', y: res.map((t) => t.n), x: res.map((t) => t.up), name: 'Favourable', marker: { color: withAlpha(C.c[0], 0.85) }, base: 0, hovertemplate: '%{y}<br>%{x:+,.0f} Rs<extra></extra>' },
      { type: 'bar', orientation: 'h', y: res.map((t) => t.n), x: res.map((t) => t.dn), name: 'Unfavourable', marker: { color: withAlpha(C.c[1], 0.85) }, base: 0, hovertemplate: '%{y}<br>%{x:+,.0f} Rs<extra></extra>' },
    ], { barmode: 'overlay', margin: { l: 170 }, xaxis: { title: { text: `change in value per share from ${rs(base)}` } }, shapes: [vline(0, C.faint, 'solid')] });
  }

  async function viewMC(E, r) {
    const st = viewMC.st || (viewMC.st = { sg: 0.03, sm: 0.025, sw: 0.01, sgT: 0.01, sp: 0.04, n: 5000 });
    const p0 = panel({ title: 'Monte Carlo valuation', sub: 'uncertain inputs drawn from normal distributions', span: 12 });
    const again = debounce(() => recompute(), 200);
    p0.body.append(h('div', { class: 'controls row' },
      slider({ label: 'Growth path, s.d.', min: 0, max: 0.1, step: 0.0025, value: st.sg, fmt: (v) => pct(v, 1), onInput: (v) => { st.sg = v; again(); } }),
      slider({ label: 'Steady margin, s.d.', min: 0, max: 0.1, step: 0.0025, value: st.sm, fmt: (v) => pct(v, 1), onInput: (v) => { st.sm = v; again(); } }),
      slider({ label: 'Discount rate, s.d.', min: 0, max: 0.03, step: 0.001, value: st.sw, fmt: (v) => pct(v, 1), onInput: (v) => { st.sw = v; again(); } }),
      slider({ label: 'Long-run growth, s.d.', min: 0, max: 0.03, step: 0.001, value: st.sgT, fmt: (v) => pct(v, 1), onInput: (v) => { st.sgT = v; again(); } }),
      ...(P.projOn ? [slider({ label: 'Project return, s.d.', min: 0, max: 0.15, step: 0.005, value: st.sp, fmt: (v) => pct(v, 1), onInput: (v) => { st.sp = v; again(); } })] : []),
      seg({ label: 'Runs', options: [[2000, '2k'], [5000, '5k'], [20000, '20k']], value: st.n, onChange: (v) => { st.n = +v; again(); } })));
    const p1 = panel({ title: 'Distribution of value per share', span: 8 });
    const c1 = chartBox('tall'); p1.body.append(c1);
    const p2 = panel({ title: 'Which input matters most?', sub: 'rank correlation with value', span: 4 });
    const c2 = chartBox('tall'); p2.body.append(c2);
    out.append(p0.el, h('div', { class: 'grid' }, p1.el, p2.el));
    const R = M.rng(11), n = st.n, vals = [], draws = { g: [], m: [], w: [], gT: [], p: [] };
    for (let i = 0; i < n; i++) {
      const dg = st.sg * R.n(), dm = st.sm * R.n(), dw = st.sw * R.n(), dgT = st.sgT * R.n(), dp = st.sp * R.n();
      const w = Math.max(r.W + dw, 0.03), gT = Math.min(E.gT + dgT, w - 0.01);
      const v = V.dcf({ ...E, g1: E.g1 + dg, g5: E.g5 + dg, m5: Math.max(E.m5 + dm, 0), waccOverride: w, gT, projReturn: Math.max((E.projReturn || 0) + (P.projOn ? dp : 0), 0) }).perShare;
      vals.push(v); draws.g.push(dg); draws.m.push(dm); draws.w.push(dw); draws.gT.push(dgT); draws.p.push(dp);
      if (i % 1000 === 999) await idle(() => 0);
    }
    const s = Float64Array.from(vals).sort();
    const below = vals.filter((v) => v < P.price).length / n;
    const rank = (a) => { const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]); const rk = new Array(a.length); idx.forEach(([, i], j) => { rk[i] = j; }); return rk; };
    const rv = rank(vals);
    const names = [['g', 'Growth path'], ['m', 'Steady margin'], ['w', 'Discount rate'], ['gT', 'Long-run growth'], ...(P.projOn ? [['p', 'Project return']] : [])];
    const rc = names.map(([kk, lab]) => ({ lab, c: M.corr(rank(draws[kk]), rv) })).sort((a, b) => Math.abs(a.c) - Math.abs(b.c));
    const lo = M.sortedQuantile(s, 0.005), hi = M.sortedQuantile(s, 0.995);
    const hst = M.histogram(vals, 60, lo, hi);
    draw(c1, [{ type: 'bar', x: hst.x, y: hst.y, width: hst.w * 0.92, marker: { color: hst.x.map((x) => (x < P.price ? withAlpha(C.c[1], 0.8) : withAlpha(C.c[0], 0.8))) }, hovertemplate: 'Rs %{x:,.0f}<br>%{y} runs<extra></extra>' }],
      { xaxis: { title: { text: 'value per share, Rs' } }, yaxis: { title: { text: 'runs' } }, showlegend: false, bargap: 0,
        shapes: [vline(P.price, C.accent, 'dash', 'price'), vline(M.sortedQuantile(s, 0.5), C.text2, 'dot', 'median')] });
    draw(c2, [{ type: 'bar', orientation: 'h', y: rc.map((x) => x.lab), x: rc.map((x) => x.c), marker: { color: rc.map((x) => (x.c > 0 ? C.c[0] : C.c[1])) }, hovertemplate: '%{y}: %{x:.2f}<extra></extra>' }],
      { margin: { l: 120 }, xaxis: { range: [-1, 1], title: { text: 'Spearman correlation' } }, shapes: [vline(0, C.faint, 'solid')], showlegend: false });
    p1.body.append(h('div', { class: 'kv', style: { marginTop: '8px' } },
      h('div', {}, 'Probability value is below the price'), h('div', { class: below > 0.5 ? 'neg' : 'pos' }, pct(below, 1)),
      h('div', {}, '5th / 50th / 95th percentile'), h('div', {}, `${rs(M.sortedQuantile(s, 0.05))} / ${rs(M.sortedQuantile(s, 0.5))} / ${rs(M.sortedQuantile(s, 0.95))}`)));
  }

  function viewDiag(E, r) {
    const y1 = r.rows[0];
    const ebitda0 = P.revenue * P.m1;
    const ni = (y1.ebit - (P.interest || 0)) * (1 - P.tax);
    const mcap = P.price * P.shares;
    const roic = y1.nopat / (P.investedCapital || NaN);
    const reinv = (y1.capex - y1.da + y1.dnwc) / y1.nopat;
    const fundG = reinv * roic;
    const icov = y1.ebit / (P.interest || NaN);
    const nde = P.netDebt / ebitda0;
    const fcfy = y1.fcff / r.marketEV;
    const pe = mcap / ni;
    const rowsD = [
      ['Market EV / EBITDA', xf(r.marketEV / ebitda0, 1), r.marketEV / ebitda0 > 25 ? 'neg' : r.marketEV / ebitda0 < 8 ? 'pos' : ''],
      ['Price / next-year earnings (approx.)', xf(pe, 1), pe > 40 ? 'neg' : pe < 15 ? 'pos' : ''],
      ['FCF yield on market EV, year 1', pct(fcfy, 1), fcfy < 0.02 ? 'neg' : fcfy > 0.06 ? 'pos' : ''],
      ['ROIC, year 1', pct(roic, 1), roic > r.W ? 'pos' : 'neg'],
      ['Discount rate', pct(r.W, 1), ''],
      ['Reinvestment rate (net capex + ΔNWC) / NOPAT', pct(reinv, 0), ''],
      ['Growth these two can fund: reinvestment × ROIC', pct(fundG, 1), Math.abs(fundG - E.g5) > 0.04 ? 'neg' : 'pos'],
      ['Net debt / EBITDA', xf(nde, 2), nde > 3 ? 'neg' : nde < 1 ? 'pos' : ''],
      ['Interest cover (EBIT / interest)', xf(icov, 1), icov < 3 ? 'neg' : icov > 8 ? 'pos' : ''],
      ['Terminal value share of EV', pct(r.tvShare, 0), r.tvShare > 0.8 ? 'neg' : ''],
    ];
    const p1 = panel({ title: 'Ratio diagnostics', span: 6 });
    p1.body.append(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('tbody', {}, ...rowsD.map(([a, b, t]) => h('tr', {}, h('td', {}, a), h('td', { class: `n ${t}` }, b)))))));
    const notes = [];
    notes.push(r.upside < -0.2 ? `<b>The price is ${pct(-r.upside, 0)} above this value.</b> The market expects more than these assumptions; the Reverse DCF view shows how much more.` : r.upside > 0.2 ? `<b>This value is ${pct(r.upside, 0)} above the price.</b> Either the market doubts these assumptions or the company is cheap. Check which input you are most optimistic about in the Tornado chart.` : '<b>Value and price are close.</b> The market and these assumptions broadly agree.');
    if (roic < r.W) notes.push(`ROIC (${pct(roic, 1)}) is below the discount rate (${pct(r.W, 1)}). Growth then <b>destroys</b> value: each rupee reinvested earns less than investors require.`);
    else notes.push(`ROIC (${pct(roic, 1)}) is above the discount rate (${pct(r.W, 1)}), so growth adds value. The spread is ${pct(roic - r.W, 1)}.`);
    if (Math.abs(fundG - E.g5) > 0.04) notes.push(`<b>Consistency check:</b> the reinvestment you assume can fund about ${pct(fundG, 1)} growth at this ROIC, but you assume ${pct(E.g5, 1)} by year 5. Raise capex or ROIC, or lower growth.`);
    if (r.tvShare > 0.8) notes.push(`Terminal value is ${pct(r.tvShare, 0)} of the total, so the answer rests mostly on the long-run growth and discount rate. Prefer the value-driver method, which ties growth to reinvestment.`);
    if (P.tvMethod === 'gordon' && E.gT > 0.07) notes.push('Long-run growth above about 7% in rupees is above India\'s likely long-run nominal GDP growth path for a mature firm. Use it with care.');
    if (nde > 3) notes.push(`Net debt is ${xf(nde, 1)} EBITDA, above the 3x limit common in Indian loan agreements: funding risk matters as much as value.`);
    if (P.projOn) { const tot = String(P.projCapexReal || '').split(',').map(Number).reduce((x, y) => x + (y || 0), 0) + (+P.projSunkReal || 0); notes.push(`The growth project costs ${int(tot)} in total, of which ${int(+P.projSunkReal || 0)} is already spent. Spent money is sunk: it counts in the project's return on total cost, but not in the decision to finish it (see Capex & real options).`); }
    const p2 = panel({ title: 'Automatic commentary', span: 6 });
    p2.body.append(read(...notes));
    out.append(h('div', { class: 'grid' }, p1.el, p2.el));
  }

  buildInputs();
  recompute();
}

// ------------------------------------------------------------------ 2. Advanced methods and football field
async function advanced(root) {
  const C = colors();
  const A = {
    sun: { label: 'Sun Pharma (FY26)', bv: 83570, ni: 11509, payout: 0.334, shares: 239.93, price: 2171, ke: 0.1215, roe: 0.138, roeFade: 0.13, gHigh: 0.12, years: 10, gStable: 0.05, ic: 52000, roic: 0.24, wacc: 0.1183, netDebt: -29866.5, ebitda: 16501, debt: 4627, kd: 0.075, tax: 0.24, beta: 0.67, rf: 0.0741, erp: 0.0708, pDistress: 0.0, distressCost: 0.2, peerEV: [18, 26], peerPE: [28, 40], persistence: 0.6 },
    generic: { label: 'Template', bv: 2500, ni: 450, payout: 0.25, shares: 10, price: 1200, ke: 0.14, roe: 0.18, roeFade: 0.15, gHigh: 0.14, years: 10, gStable: 0.05, ic: 3500, roic: 0.16, wacc: 0.125, netDebt: 800, ebitda: 900, debt: 1200, kd: 0.09, tax: 0.25, beta: 1.0, rf: 0.0725, erp: 0.07, pDistress: 0.05, distressCost: 0.2, peerEV: [10, 16], peerPE: [18, 28], persistence: 0.6 },
  };
  let key = 'sun', S = { ...A[key] };
  const k = kpis([]);
  const box = h('div', { class: 'controls row' });
  const pIn = panel({ title: 'Inputs', span: 12, actions: [select({ options: Object.entries(A).map(([a, b]) => [a, b.label]), value: key, onChange: (v) => { key = v; S = { ...A[v] }; build(); upd(); } })] });
  pIn.body.append(h('p', { class: 'desc', html: 'The same company valued five ways. Each method answers a different question, so a range is more honest than one number. Sun Pharma inputs come from the FY26 accounts in the Sun–Organon workbook; ROE, cost of equity and peer multiples are my assumptions and can be changed.' }), box);
  const p1 = panel({ title: 'Football field', sub: 'value per share, low to high', span: 12 });
  const c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'Method notes', span: 12 });
  const notes = h('div'); p2.body.append(notes);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pIn.el, p1.el, p2.el)));
  function f(kk, label, kind, o = {}) {
    if (kind === 'num') return numInput({ label, value: S[kk], suffix: o.suffix, onChange: (v) => { S[kk] = v; upd(); } });
    return slider({ label, min: o.min ?? 0, max: o.max ?? 0.4, step: o.step ?? 0.0025, value: S[kk], fmt: (v) => (kind === 'pct' ? pct(v, 1) : v.toFixed(2)), onInput: (v) => { S[kk] = v; upd(); } });
  }
  function build() {
    box.innerHTML = '';
    box.append(f('bv', 'Book equity', 'num', { suffix: 'Rs cr' }), f('ni', 'Net profit, last year', 'num', { suffix: 'Rs cr' }), f('payout', 'Dividend payout', 'pct', { max: 1 }),
      f('ke', 'Cost of equity', 'pct', { min: 0.06, max: 0.25 }), f('roe', 'ROE, next year', 'pct', { max: 0.6 }), f('roeFade', 'ROE after 10 years', 'pct', { max: 0.6 }),
      f('gHigh', 'Earnings growth, high phase', 'pct', { min: -0.05, max: 0.4 }), f('gStable', 'Stable growth', 'pct', { max: 0.1 }),
      f('roic', 'ROIC', 'pct', { max: 0.6 }), f('wacc', 'WACC', 'pct', { min: 0.05, max: 0.2 }), f('ic', 'Invested capital', 'num', { suffix: 'Rs cr' }),
      f('debt', 'Gross debt', 'num', { suffix: 'Rs cr' }), f('netDebt', 'Net debt', 'num', { suffix: 'Rs cr' }), f('ebitda', 'EBITDA', 'num', { suffix: 'Rs cr' }),
      f('pDistress', 'Probability of distress', 'pct', { max: 0.5 }), f('persistence', 'Persistence of excess returns (Ohlson ω)', 'x', { min: 0, max: 0.95, step: 0.05 }),
      f('shares', 'Shares', 'num', { suffix: 'crore' }), f('price', 'Share price', 'num', { suffix: 'Rs' }));
  }
  function ddm(s, dke = 0) {
    const ke = s.ke + dke; let pv = 0, eps = s.ni / s.shares;
    for (let t = 1; t <= s.years; t++) { eps *= 1 + s.gHigh; pv += eps * s.payout / (1 + ke) ** t; }
    const stablePayout = 1 - s.gStable / Math.max(s.roeFade, 0.01); // sustainable payout = 1 − g/ROE
    const tv = eps * (1 + s.gStable) * stablePayout / (ke - s.gStable);
    return pv + tv / (1 + ke) ** s.years;
  }
  function ri(s, dke = 0) {
    const ke = s.ke + dke; let bv = s.bv, pv = 0, last = 0;
    for (let t = 1; t <= s.years; t++) {
      const roe = s.roe + (s.roeFade - s.roe) * (t - 1) / (s.years - 1);
      const e = roe * bv; const r = e - ke * bv; pv += r / (1 + ke) ** t; last = r;
      bv += e * (1 - s.payout);
    }
    const tv = last * s.persistence / (1 + ke - s.persistence);
    return (s.bv + pv + tv / (1 + ke) ** s.years) / s.shares;
  }
  function eva(s, dw = 0) {
    const w = s.wacc + dw; let ic = s.ic, pv = 0, last = 0;
    for (let t = 1; t <= s.years; t++) { const e = (s.roic - w) * ic; pv += e / (1 + w) ** t; last = e; ic *= 1 + s.gHigh * (1 - (t - 1) / s.years) + s.gStable * ((t - 1) / s.years); }
    const tv = last * (1 + s.gStable) / (w - s.gStable);
    return (s.ic + pv + tv / (1 + w) ** s.years - s.netDebt) / s.shares;
  }
  function apv(s, dk = 0) {
    const E = s.price * s.shares, D = Math.max(s.debt, 0);
    const bu = s.beta / (1 + (1 - s.tax) * D / E);
    const ku = s.rf + bu * s.erp + dk;
    // unlevered firm valued on FCFF approximated from NOPAT and the reinvestment needed for growth (g = reinvestment × ROIC)
    let pv = 0, nopat = s.ebitda * 0.85 * (1 - s.tax);
    for (let t = 1; t <= s.years; t++) { const g = s.gHigh + (s.gStable - s.gHigh) * (t - 1) / (s.years - 1); nopat *= 1 + g; pv += nopat * (1 - g / s.roic) / (1 + ku) ** t; }
    const tv = nopat * (1 + s.gStable) * (1 - s.gStable / s.roic) / (ku - s.gStable);
    const vu = pv + tv / (1 + ku) ** s.years;
    const shield = s.tax * D; // permanent debt: PV of tax shields = t × D (Modigliani–Miller)
    const distress = s.pDistress * s.distressCost * vu;
    return { v: (vu + shield - distress - s.netDebt) / s.shares, vu, shield, distress, ku };
  }
  function upd() {
    const eps = S.ni / S.shares;
    const methods = [
      ['Dividend discount (2-stage)', ddm(S, 0.01), ddm(S, -0.01), ddm(S)],
      ['Residual income (Ohlson)', ri(S, 0.01), ri(S, -0.01), ri(S)],
      ['Economic value added', eva(S, 0.01), eva(S, -0.01), eva(S)],
      ['Adjusted present value', apv(S, 0.01).v, apv(S, -0.01).v, apv(S).v],
      ['Peer EV / EBITDA', (S.peerEV[0] * S.ebitda - S.netDebt) / S.shares, (S.peerEV[1] * S.ebitda - S.netDebt) / S.shares, null],
      ['Peer P/E', S.peerPE[0] * eps, S.peerPE[1] * eps, null],
    ];
    const ap = apv(S);
    k.update([
      { l: 'Residual income value', v: rs(ri(S)), tone: 'acc' },
      { l: 'DDM value', v: rs(ddm(S)) },
      { l: 'EVA value', v: rs(eva(S)) },
      { l: 'APV value', v: rs(ap.v), d: `tax shield ${int(ap.shield)} · distress −${int(ap.distress)}` },
      { l: 'Price / book', v: xf(S.price * S.shares / S.bv, 1), d: `ROE ${pct(S.roe, 1)} vs ke ${pct(S.ke, 1)}` },
      { l: 'Price', v: rs(S.price) },
    ]);
    const ord = methods.slice().reverse();
    draw(c1, [
      { type: 'bar', orientation: 'h', y: ord.map((m) => m[0]), x: ord.map((m) => Math.abs(m[2] - m[1])), base: ord.map((m) => Math.min(m[1], m[2])), marker: { color: ord.map((_, i) => withAlpha(C.c[i % 8], 0.8)) },
        customdata: ord.map((m) => [Math.min(m[1], m[2]), Math.max(m[1], m[2])]), hovertemplate: '%{y}<br>Rs %{customdata[0]:,.0f} – %{customdata[1]:,.0f}<extra></extra>' },
      { type: 'scatter', mode: 'markers', y: ord.filter((m) => m[3] != null).map((m) => m[0]), x: ord.filter((m) => m[3] != null).map((m) => m[3]), marker: { color: C.text, size: 9, symbol: 'line-ns-open', line: { width: 2 } }, name: 'central', hovertemplate: 'central Rs %{x:,.0f}<extra></extra>' },
    ], { margin: { l: 190 }, xaxis: { range: (() => { const all = methods.flatMap((m) => [m[1], m[2]]).concat(S.price); const lo = Math.min(...all), hi = Math.max(...all); return [lo - (hi - lo) * 0.06, hi + (hi - lo) * 0.06]; })(), title: { text: 'value per share, Rs (range: cost of capital ±1 pt, or peer multiple range)' } }, showlegend: false, shapes: [vline(S.price, C.accent, 'dash', 'price')] });
    notes.innerHTML = '';
    notes.append(read(
      '<b>Dividend discount model</b> (Gordon, 1959; two-stage form): value of the dividends a minority shareholder receives. Stable payout is set to 1 − g/ROE so growth is funded consistently.',
      '<b>Residual income</b> (Edwards and Bell, 1961; Ohlson, 1995): book value plus the present value of profit above the cost of equity. A company earning exactly its cost of equity is worth its book value. ω sets how quickly excess returns fade after year 10.',
      '<b>Economic value added</b> (Stewart, 1991): invested capital plus the present value of (ROIC − WACC) × capital. Same answer as DCF when the assumptions are consistent.',
      '<b>Adjusted present value</b> (Myers, 1974): value the firm as if it had no debt at the unlevered cost of capital, then add the tax saved by debt (t × D for permanent debt, Modigliani and Miller, 1963) and subtract expected distress costs (probability × 20% of unlevered value).',
      '<b>Multiples</b>: what similar companies trade at. Fast, but it inherits whatever optimism or pessimism the market has about the whole sector.',
      'Implementation: Sumukha K Nayak.',
    ));
  }
  build(); upd();
}

// ------------------------------------------------------------------ 3. M&A lab
async function ma(root) {
  const C = colors();
  const PRE = {
    sun: {
      label: 'Sun Pharma buys Organon (2026)', unit: '$ million',
      note: 'Inputs from the Sun–Organon workbook in $ million, year 1 = FY28: Sun-alone net profit $1,464m (EPS Rs 56.34 × 2,399.3m shares at Rs 92.35/$) growing 11.2% a year; Organon operating profit $1,411m before interest (its after-tax profit of $1,009m at a 28.5% tax rate) growing 3.5%; offer $14 × 285m shares; headline EV $11,750m; Sun cash $2,250m earning 4%; new loan at 5.25%; product rights $4,500m over 12 years; inventory step-up in year 1; synergies $350m reached 15/50/85/100% with costs 175/125/50. Simplification: the loan is not repaid, so later years show less accretion than the workbook. Workbook: EPS +4.6% (FY28), +32% (FY30), NPV about $25m; this model gives +5.6%, +30% and NPV about −$50m.',
      a: { ni: 1463.7, g: 0.112, shares: 2399.3, price: 23.51 },
      t: { ebit: 1411, growth: 0.035, tax: 0.285, sharesOut: 285, priceBefore: 6.91, netDebt: 7760 },
      d: { offer: 14, cashUsed: 2250, stockPct: 0, rate: 0.0525, cashYield: 0.04, rights: 4500, life: 12, stepUp: 150, syn: 350, ramp: '0.15,0.5,0.85,1,1', integ: '175,125,50,0,0', fees: 165, wacc: 0.105, gT: -0.01, taxDeal: 0.25 },
    },
    generic: {
      label: 'Template: Indian acquirer, all-cash', unit: 'Rs crore', note: 'A template in Rs crore. Replace the inputs with your own deal.',
      a: { ni: 2000, g: 0.12, shares: 50, price: 1500 },
      t: { ebit: 520, growth: 0.08, tax: 0.25, sharesOut: 20, priceBefore: 250, netDebt: 500 },
      d: { offer: 325, cashUsed: 1000, stockPct: 0.3, rate: 0.085, cashYield: 0.065, rights: 1500, life: 10, stepUp: 0, syn: 120, ramp: '0.3,0.7,1,1,1', integ: '80,40,0,0,0', fees: 60, wacc: 0.12, gT: 0.05, taxDeal: 0.25 },
    },
  };
  let key = 'sun', D = JSON.parse(JSON.stringify(PRE[key]));
  const k = kpis([]);
  const box = h('div', { class: 'controls row' });
  const noteBox = h('p', { class: 'desc' });
  const pIn = panel({ title: 'Deal inputs', span: 12, actions: [select({ options: Object.entries(PRE).map(([a, b]) => [a, b.label]), value: key, onChange: (v) => { key = v; D = JSON.parse(JSON.stringify(PRE[v])); build(); upd(); } })] });
  pIn.body.append(noteBox, box);
  const p1 = panel({ title: 'EPS accretion / dilution by year', span: 6 });
  const c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'Accretion in year 3: premium × synergies', span: 6 });
  const c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'Value test: is the price justified?', span: 6 });
  const c3 = chartBox('short'); p3.body.append(c3);
  const p4 = panel({ title: 'Reading', span: 6 });
  const rd = h('div'); p4.body.append(rd);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pIn.el, p1.el, p2.el, p3.el, p4.el),
    h('p', { class: 'desc' }, 'Accretion and dilution: standard merger-model practice (Rosenbaum and Pearl, Investment Banking). Value test: target value plus present value of synergies, against price paid and costs (Bruner, Applied Mergers and Acquisitions). Implementation: Sumukha K Nayak.')));
  const n = (obj, kk, label, suffix) => numInput({ label, value: obj[kk], suffix, onChange: (v) => { obj[kk] = v; upd(); } });
  const sp = (obj, kk, label, min, max, step = 0.0025) => slider({ label, min, max, step, value: obj[kk], fmt: (v) => pct(v, 2), onInput: (v) => { obj[kk] = v; upd(); } });
  const tx = (obj, kk, label) => { const i = h('input', { type: 'text', value: obj[kk] }); i.addEventListener('change', () => { obj[kk] = i.value; upd(); }); return h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, label), h('span', { class: 'faint' }, 'years 1–5')), i); };
  function build() {
    noteBox.textContent = D.note;
    const u = D.unit;
    box.innerHTML = '';
    box.append(
      n(D.a, 'ni', `Acquirer net profit alone, year 1 (${u})`), sp(D.a, 'g', 'Acquirer profit growth a year', -0.1, 0.3), n(D.a, 'shares', 'Acquirer shares (m or crore)'), n(D.a, 'price', 'Acquirer share price'),
      n(D.t, 'ebit', `Target operating profit, year 1 (${u})`), sp(D.t, 'growth', 'Target profit growth a year', -0.1, 0.2), sp(D.t, 'tax', 'Target tax rate', 0, 0.4),
      n(D.t, 'sharesOut', 'Target shares'), n(D.t, 'priceBefore', 'Target price before the deal'), n(D.t, 'netDebt', `Target net debt and other claims (${u})`),
      n(D.d, 'offer', 'Offer price per target share'), n(D.d, 'cashUsed', `Acquirer cash used (${u})`), sp(D.d, 'stockPct', 'Equity price paid in acquirer shares', 0, 1, 0.05),
      sp(D.d, 'rate', 'Interest on new debt', 0.02, 0.15), sp(D.d, 'cashYield', 'Interest lost on cash used', 0, 0.12),
      n(D.d, 'rights', `Fair value of intangibles (${u})`), n(D.d, 'life', 'Amortisation life (years)'), n(D.d, 'stepUp', `Inventory step-up, year 1 (${u})`),
      n(D.d, 'syn', `Full yearly synergies (${u})`), tx(D.d, 'ramp', 'Synergy ramp'), tx(D.d, 'integ', `Integration costs (${u})`),
      sp(D.d, 'wacc', 'Discount rate for target', 0.05, 0.2), sp(D.d, 'gT', 'Target long-run growth', -0.03, 0.06));
  }
  const list = (s) => String(s).split(/[,\s]+/).map(Number);
  function model(Dd, offer = Dd.d.offer, syn = Dd.d.syn) {
    const { a, t, d } = Dd;
    const equityPrice = offer * t.sharesOut;
    const ev = equityPrice + t.netDebt;
    const stock = equityPrice * d.stockPct;
    const newShares = stock / a.price;
    const debt = Math.max(ev - d.cashUsed - stock, 0); // new borrowing pays the rest, including refinancing the target's debt
    const ramp = list(d.ramp), integ = list(d.integ);
    const yrs = [];
    for (let y = 1; y <= 5; y++) {
      const aNI = a.ni * (1 + a.g) ** (y - 1);
      const tProfit = t.ebit * (1 + t.growth) ** (y - 1) * (1 - t.tax);
      const s = syn * (ramp[y - 1] ?? 1) - (integ[y - 1] || 0);
      const deal = (s - d.rights / d.life - (y === 1 ? d.stepUp || 0 : 0) - debt * d.rate - d.cashUsed * d.cashYield) * (1 - d.taxDeal);
      const eps0 = aNI / a.shares, eps = (aNI + tProfit + deal) / (a.shares + newShares);
      yrs.push({ y, eps, acc: eps / eps0 - 1, syn: s, niAdd: tProfit + deal });
    }
    // value test: the target's after-tax operating profit, held in steady state (reinvestment = depreciation), plus after-tax synergies
    const W = d.wacc, g = d.gT;
    let pvT = 0, pvS = 0;
    for (let y = 1; y <= 5; y++) {
      pvT += t.ebit * (1 + t.growth) ** (y - 1) * (1 - t.tax) / (1 + W) ** y;
      pvS += (syn * (ramp[y - 1] ?? 1) - (integ[y - 1] || 0)) * (1 - d.taxDeal) / (1 + W) ** y;
    }
    pvT += t.ebit * (1 + t.growth) ** 4 * (1 - t.tax) * (1 + g) / (W - g) / (1 + W) ** 5;
    pvS += syn * (1 - d.taxDeal) * (1 + g) / (W - g) / (1 + W) ** 5;
    const npv = pvT + pvS - ev - d.fees;
    const premium = offer / t.priceBefore - 1;
    return { yrs, ev, equityPrice, debt, newShares, pvT, pvS, npv, premium, own: a.shares / (a.shares + newShares) };
  }
  function upd() {
    const r = model(D);
    const breakeven = M.bisect((s) => model(D, D.d.offer, s).yrs[2].acc, -1e5, 1e5, 1e-6);
    const maxOffer = M.bisect((o) => model(D, o).npv, D.t.priceBefore * 0.2, D.t.priceBefore * 10, 1e-6);
    k.update([
      { l: 'Enterprise value paid', v: int(r.ev), d: `premium ${pct(r.premium, 0)} to undisturbed price` },
      { l: 'EPS change, year 2', v: spct(r.yrs[1].acc, 1), tone: r.yrs[1].acc >= 0 ? 'pos' : 'neg' },
      { l: 'EPS change, year 5', v: spct(r.yrs[4].acc, 1), tone: r.yrs[4].acc >= 0 ? 'pos' : 'neg' },
      { l: 'Deal NPV to acquirer', v: int(r.npv), tone: r.npv >= 0 ? 'pos' : 'neg', d: 'target value + synergies − price − fees' },
      { l: 'Highest price with NPV ≥ 0', v: isFinite(maxOffer) ? fmt(maxOffer, 2) : '–', tone: 'acc', d: `offer ${fmt(D.d.offer, 2)}` },
      { l: 'Synergies to break even, yr 3', v: isFinite(breakeven) ? int(breakeven) : '–', d: `assumed ${int(D.d.syn)}` },
    ]);
    draw(c1, [{ type: 'bar', x: r.yrs.map((y) => 'Year ' + y.y), y: r.yrs.map((y) => y.acc), marker: { color: r.yrs.map((y) => (y.acc >= 0 ? C.pos : C.neg)) }, text: r.yrs.map((y) => spct(y.acc, 1)), textposition: 'outside', cliponaxis: false, textfont: { color: C.text2 }, hovertemplate: '%{x}: %{y:.1%}<extra></extra>' }],
      { yaxis: { tickformat: '.0%', title: { text: 'change in acquirer EPS' } }, shapes: [hline(0, C.faint, 'solid')], showlegend: false });
    const prems = M.range(9, D.d.offer * 0.8, D.d.offer * 0.05), syns = M.range(9, 0, D.d.syn * 0.25 || 10);
    const z = syns.map((s) => prems.map((o) => model(D, o, s).yrs[2].acc));
    draw(c2, [{ type: 'heatmap', x: prems.map((o) => fmt(o, 2)), y: syns.map((s) => int(s)), z, zmid: 0, colorscale: [[0, '#eb6263'], [0.5, C.panel2 || '#383838'], [1, '#338ced']], showscale: false,
      text: z.map((row) => row.map((v) => spct(v, 1))), texttemplate: '%{text}', textfont: { size: 9.5, color: C.text }, hovertemplate: 'offer %{x} · synergies %{y}<br>EPS %{z:.1%}<extra></extra>' }],
    { xaxis: { title: { text: 'offer per share' }, type: 'category' }, yaxis: { title: { text: 'full yearly synergies' }, type: 'category' } });
    draw(c3, [{ type: 'waterfall', orientation: 'v', x: ['Target value alone', 'Synergies (PV)', 'Price paid (EV)', 'Fees', 'NPV'], y: [r.pvT, r.pvS, -r.ev, -D.d.fees, 0], measure: ['relative', 'relative', 'relative', 'relative', 'total'],
      increasing: { marker: { color: C.c[0] } }, decreasing: { marker: { color: C.c[1] } }, totals: { marker: { color: r.npv >= 0 ? C.pos : C.neg } }, connector: { line: { color: C.line2 } },
      text: [r.pvT, r.pvS, -r.ev, -D.d.fees, r.npv].map(int), textposition: 'outside', cliponaxis: false, hovertemplate: '%{x}: %{y:,.0f}<extra></extra>' }], { showlegend: false });
    rd.innerHTML = '';
    rd.append(read(
      `EPS ${r.yrs[1].acc >= 0 ? 'rises' : 'falls'} ${pct(Math.abs(r.yrs[1].acc), 1)} in year 2. Accretion only says the target earns more than the cost of the money used to buy it, after interest at ${pct(D.d.rate, 2)}. Cheap debt makes almost any deal accretive.`,
      `The value test is stricter: the target is worth ${int(r.pvT)} alone and the synergies ${int(r.pvS)}, against ${int(r.ev)} paid. NPV ${int(r.npv)}. ${r.npv < 0 ? 'The seller keeps more of the synergies than the buyer.' : 'The buyer keeps part of the synergies.'}`,
      `Paying in shares (${pct(D.d.stockPct, 0)} here) leaves current owners with ${pct(r.own, 1)} of the combined company.`,
      key === 'sun' ? '<b>From the project:</b> the full workbook (with Organon\'s falling sales, debt paydown and scenarios) found EPS +4.6% in FY28 yet value below the price paid in 56% of 20,000 simulations. EPS and value tell different stories.' : '',
    ));
  }
  build(); upd();
}

// ------------------------------------------------------------------ 4. Capex and real options
async function capex(root) {
  const C = colors();
  const PRE = {
    deepak: { label: 'Deepak Nitrite polycarbonate plant', note: 'From the workbook: total cost Rs 11,700 crore, of which Rs 3,300 crore already spent; remaining spending 850 / 2,300 / 2,500 / 2,750 (H2 FY27 to FY30); EBIT 15% of cost at full use reached 30% in FY30 and 70% in FY31; working capital Rs 1,000 crore; tax 25.2%; 12% discount rate; 5% growth after year 10. Simplified: one cash flow a year, the plant\'s operating profit is after depreciation, and upkeep spending equals depreciation; growth after year 10 is paid for by reinvesting at the plant\'s own return. On these rules a 15% return gives an IRR of 9.6% on total cost, close to the workbook\'s 10%.',
      p: { capex: '850,2300,2500,2750', sunk: 3300, ebitPct: 0.15, ramp: '0,0,0,0.3,0.7,1', life: 25, wc: 1000, tax: 0.252, rate: 0.12, years: 10, g: 0.05, vol: 0.35, optT: 3, expand: 0.5, expandCost: 0.45, salvage: 0.4 } },
    generic: { label: 'Template: new factory', note: 'A neutral template in Rs crore.', p: { capex: '500,300', sunk: 0, ebitPct: 0.2, ramp: '0,0.5,1', life: 15, wc: 100, tax: 0.25, rate: 0.12, years: 10, g: 0.03, vol: 0.3, optT: 3, expand: 0.5, expandCost: 0.5, salvage: 0.5 } },
  };
  let key = 'deepak', P = { ...PRE[key].p };
  const k = kpis([]);
  const box = h('div', { class: 'controls row' });
  const noteBox = h('p', { class: 'desc' });
  const pIn = panel({ title: 'Project inputs', span: 12, actions: [select({ options: Object.entries(PRE).map(([a, b]) => [a, b.label]), value: key, onChange: (v) => { key = v; P = { ...PRE[v].p }; build(); upd(); } })] });
  pIn.body.append(noteBox, box);
  const p1 = panel({ title: 'Cash flows', sub: 'Rs crore', span: 7 });
  const c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'NPV profile', sub: 'NPV against discount rate', span: 5 });
  const c2 = chartBox(); p2.body.append(c2);
  const pOpt = panel({ title: 'Real options: flexibility has value', badge: 'ext', span: 12 });
  const optBox = h('div', { class: 'controls row' });
  const ok = kpis([]);
  pOpt.body.append(h('p', { class: 'desc', html: 'A DCF assumes the plan is fixed. Managers can expand if prices are good, abandon and sell the assets if they are bad, or wait. Each right is an option on the project\'s value, priced here with Black–Scholes and a Cox–Ross–Rubinstein binomial tree. Underlying S = present value of the project\'s operating cash flows; volatility = uncertainty of that value.' }), optBox, ok);
  const p3 = panel({ title: 'Binomial tree: option to expand', sub: 'node = project value / option value; orange = exercise', span: 7 });
  const c3 = chartBox('tall'); p3.body.append(c3);
  const p4 = panel({ title: 'Option value vs volatility', span: 5 });
  const c4 = chartBox('tall'); p4.body.append(c4);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pIn.el, p1.el, p2.el, pOpt.el, p3.el, p4.el),
    h('p', { class: 'desc' }, 'Theory: Myers (1977) on real options; Black and Scholes (1973); Cox, Ross and Rubinstein (1979); Dixit and Pindyck (1994); Trigeorgis (1996). Implementation and the Deepak Nitrite case: Sumukha K Nayak.')));
  const list = (s) => String(s).split(/[,\s]+/).map(Number).filter(isFinite);
  const n = (kk, label, suffix) => numInput({ label, value: P[kk], suffix, onChange: (v) => { P[kk] = v; upd(); } });
  const sp = (kk, label, min, max, step = 0.0025) => slider({ label, min, max, step, value: P[kk], fmt: (v) => pct(v, 1), onInput: (v) => { P[kk] = v; upd(); } });
  const tx = (kk, label) => { const i = h('input', { type: 'text', value: P[kk] }); i.addEventListener('change', () => { P[kk] = i.value; upd(); }); return h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, label), h('span', { class: 'faint' }, 'comma list')), i); };
  function build() {
    noteBox.textContent = PRE[key].note;
    box.innerHTML = ''; optBox.innerHTML = '';
    box.append(tx('capex', 'Spending still to come, by year'), n('sunk', 'Already spent (sunk)', 'Rs cr'), sp('ebitPct', 'EBIT / total cost at full use', 0, 0.6), tx('ramp', 'Share of full EBIT, by year'),
      n('wc', 'Working capital', 'Rs cr'), sp('tax', 'Tax rate', 0, 0.4), sp('rate', 'Discount rate', 0.04, 0.25), sp('g', 'Growth after year 10', -0.02, 0.08));
    optBox.append(sp('vol', 'Volatility of project value', 0.05, 0.8, 0.01), slider({ label: 'Option life (years)', min: 0.5, max: 10, step: 0.5, value: P.optT, fmt: (v) => v + 'y', onInput: (v) => { P.optT = v; upd(); } }),
      sp('expand', 'Expansion adds (share of value)', 0, 1, 0.05), sp('expandCost', 'Expansion cost (share of today\'s value)', 0, 1, 0.05), sp('salvage', 'Salvage if abandoned (share of value)', 0, 1, 0.05));
  }
  function flows(rate = P.rate, includeSunk = false) {
    const cx = list(P.capex), rp = list(P.ramp);
    const cost = cx.reduce((a, b) => a + b, 0) + P.sunk;
    const cfs = [];
    const T = Math.max(P.years, cx.length + 1);
    for (let t = 0; t < T; t++) {
      const ramp = t < rp.length ? rp[t] : 1;
      const ebit = ramp * cost * P.ebitPct; // operating profit after depreciation
      const tax = Math.max(ebit, 0) * P.tax; // depreciation is spent again on upkeep, so cash = after-tax operating profit
      const wcF = -P.wc * Math.max(0, Math.min(1, ramp) - Math.min(1, t > 0 ? (t - 1 < rp.length ? rp[t - 1] : 1) : 0));
      cfs.push({ t, capex: -(cx[t] || 0), op: ebit - tax, wc: wcF });
    }
    const last = cfs[cfs.length - 1];
    const ronic = P.ebitPct * (1 - P.tax); // growth after year 10 is paid for by reinvesting at the plant's own return
    const tv = last.op * (1 + P.g) * Math.max(1 - P.g / Math.max(ronic, 1e-6), 0) / (rate - P.g);
    const net = cfs.map((c) => c.capex + c.op + c.wc);
    if (includeSunk) net[0] -= P.sunk;
    return { cfs, net, tv, cost };
  }
  function npvAt(rate, includeSunk = false) { const f = flows(rate, includeSunk); return V.npv(rate, f.net) + f.tv / (1 + rate) ** (f.net.length - 1); }
  function upd() {
    const f = flows();
    const npv = npvAt(P.rate);
    const npvAll = npvAt(P.rate, true);
    const withTV = f.net.slice(); withTV[withTV.length - 1] += f.tv;
    const irr = V.irr(withTV);
    const allIn = withTV.slice(); allIn[0] -= P.sunk;
    const irrAll = V.irr(allIn);
    let cum = 0, pb = NaN; for (let i = 0; i < f.net.length; i++) { cum += f.net[i]; if (cum >= 0 && isNaN(pb)) pb = i; }
    const pvOps = f.cfs.reduce((a, c, i) => a + (c.op + c.wc) / (1 + P.rate) ** i, 0) + f.tv / (1 + P.rate) ** (f.net.length - 1);
    const pvCapex = -f.cfs.reduce((a, c, i) => a + c.capex / (1 + P.rate) ** i, 0);
    const delay = npv - npv / (1 + P.rate);
    k.update([
      { l: 'NPV, finish the plant', v: int(npv), tone: npv >= 0 ? 'pos' : 'neg', d: 'the right decision rule' },
      { l: 'NPV incl. money spent', v: int(npvAll), tone: npvAll >= 0 ? 'pos' : 'neg', d: 'was the whole plant a good idea?' },
      { l: 'IRR, money still to spend', v: pct(irr, 1), tone: 'acc' },
      { l: 'IRR on total cost', v: pct(irrAll, 1), d: `cost ${int(f.cost)}` },
      { l: 'Payback', v: isFinite(pb) ? pb + ' years' : '> 10 years', d: 'undiscounted, remaining spend' },
      { l: 'Profitability index', v: fmt(pvOps / pvCapex, 2), d: 'PV inflows / PV spending' },
      { l: 'Cost of 1 year\'s delay', v: int(delay) },
    ]);
    const yrs = f.cfs.map((c) => 'Y' + c.t);
    draw(c1, [
      bars(yrs, f.cfs.map((c) => c.capex), 'Spending', withAlpha(C.c[1], 0.85)),
      bars(yrs, f.cfs.map((c) => c.wc), 'Working capital', withAlpha(C.c[3], 0.85)),
      bars(yrs, f.cfs.map((c) => c.op), 'After-tax operating cash', withAlpha(C.c[0], 0.85)),
      line(yrs, f.net.map((_, i) => f.net.slice(0, i + 1).reduce((a, b) => a + b, 0)), 'Cumulative', C.accent, { mode: 'lines+markers', marker: { size: 5 } }),
    ], { barmode: 'relative', yaxis: { title: { text: 'Rs crore' } }, hovermode: 'x unified' });
    const rs_ = M.range(40, P.g + 0.01, 0.005);
    draw(c2, [line(rs_, rs_.map((r) => (r > P.g + 0.002 ? npvAt(r) : null)), 'NPV, remaining spend', C.c[0]), line(rs_, rs_.map((r) => (r > P.g + 0.002 ? npvAt(r, true) : null)), 'NPV incl. sunk', C.c[1], { line: { dash: 'dash', width: 1.6, color: C.c[1] } })],
      { xaxis: { tickformat: '.0%', title: { text: 'discount rate' } }, yaxis: { title: { text: 'Rs crore' } }, shapes: [hline(0, C.faint, 'solid'), vline(P.rate, C.accent, 'dot')], legend: { y: -0.3, orientation: 'h' }, hovermode: 'x unified' });
    // Real options on S = PV of operating cash flows
    const S = Math.max(pvOps, 1), r = 0.07, T = P.optT, v = P.vol;
    const Kx = P.expandCost * S;
    const expandBS = V.bsCall(P.expand * S, Kx, T, r, v);
    const abandon = V.crr(S, P.salvage * pvCapex, T, r, v, 200, 'put').value;
    const delayCall = V.bsCall(S, pvCapex, T, r, v, 1 / Math.max(P.years, 1));
    const tree = V.crr(P.expand * S, Kx, T, r, v, 6, 'call', 0, true);
    ok.update([
      { l: 'Static NPV', v: int(npv) },
      { l: 'Option to expand (BS)', v: int(expandBS), tone: 'pos', d: `binomial ${int(V.crr(P.expand * S, Kx, T, r, v, 300, 'call').value)}` },
      { l: 'Option to abandon', v: int(abandon), tone: 'pos', d: 'American put, binomial' },
      { l: 'Expanded NPV', v: int(npv + expandBS + abandon), tone: 'acc', d: 'static + flexibility (options treated as separate)' },
      { l: 'Option to wait', v: int(delayCall), d: `call; value leaks 1/${P.years} a year · invest now ${int(S - pvCapex)}` },
    ]);
    // draw tree
    const nodesX = [], nodesY = [], txt = [], col = [];
    tree.tree.forEach((lvl, i) => lvl.forEach((nd, j) => { nodesX.push(i); nodesY.push(j - i / 2); txt.push(`${int(nd.s)}<br>${int(nd.v)}`); col.push(nd.ex ? C.accent : C.c[0]); }));
    const edges = { x: [], y: [] };
    tree.tree.forEach((lvl, i) => { if (i === tree.tree.length - 1) return; lvl.forEach((_, j) => { edges.x.push(i, i + 1, null, i, i + 1, null); edges.y.push(j - i / 2, j - (i + 1) / 2, null, j - i / 2, j + 1 - (i + 1) / 2, null); }); });
    draw(c3, [{ type: 'scatter', mode: 'lines', x: edges.x, y: edges.y, line: { color: C.line2, width: 1 }, hoverinfo: 'skip' },
      { type: 'scatter', mode: 'markers+text', x: nodesX, y: nodesY, text: txt, textposition: 'top center', textfont: { size: 9, color: C.text2 }, marker: { size: 9, color: col }, cliponaxis: false, hovertemplate: '%{text}<extra></extra>' }],
    { xaxis: { title: { text: `step (${fmt(T / 6, 2)} years each)` }, dtick: 1 }, yaxis: { visible: false, range: [-3.6, 4.2] }, showlegend: false, margin: { t: 20 } });
    const vs = M.range(30, 0.05, 0.025);
    draw(c4, [line(vs, vs.map((x) => V.bsCall(P.expand * S, Kx, T, r, x)), 'Expand', C.c[0]), line(vs, vs.map((x) => V.crr(S, P.salvage * pvCapex, T, r, x, 120, 'put').value), 'Abandon', C.c[1])],
      { xaxis: { tickformat: '.0%', title: { text: 'volatility of project value' } }, yaxis: { title: { text: 'Rs crore' } }, shapes: [vline(v, C.accent, 'dot')], hovermode: 'x unified' });
  }
  build(); upd();
}

// ------------------------------------------------------------------ 5. Case files (original project results)
async function cases(root) {
  const d = await load('corp');
  const C = colors();
  const R = d.sun_results;
  const k = kpis([
    { l: 'Sun–Organon: value < price', v: pct(R.prob.value_negative, 1), tone: 'neg', d: '20,000 simulations' },
    { l: 'EPS falls in year 1', v: pct(R.prob.acc1_negative, 1), d: 'chance' },
    { l: 'EPS falls in year 3', v: pct(R.prob.acc3_negative, 2) },
    { l: 'Synergy value ($m)', v: int(R.synergy_value), d: `${fmt(R.premium_share, 2)}x of premium paid` },
    { l: 'Deepak: value at 12%', v: 'Rs 794', d: 'price Rs 1,647' },
    { l: 'Deepak: plant return needed', v: '28.3%', tone: 'neg', d: 'needs a 46% margin' },
  ]);
  const p1 = panel({ title: 'Sun–Organon: value created for Sun ($m)', sub: '20,000 simulations', badge: 'real', span: 6 });
  const c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'Sun–Organon: what drives value vs EPS', sub: 'rank correlation', badge: 'real', span: 6 });
  const c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'Sun Pharma share price around the deal', badge: 'real', span: 12 });
  const c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Deepak Nitrite: simulated value per share', badge: 'real', span: 6 });
  const c4 = chartBox(); p4.body.append(c4);
  const p5 = panel({ title: 'Deepak Nitrite: what the price needs', badge: 'real', span: 6 });
  p5.body.append(table({
    columns: [{ key: 'irr', label: 'Project IRR', num: true }, { key: 'ret', label: 'Plant return needed', num: true }, { key: 'm', label: 'EBIT margin needed', num: true }, { key: 'v', label: 'Value / share', num: true }, { key: 'n', label: 'Meaning', cls: () => 'wrap' }],
    rows: [
      { irr: '10%', ret: '15.0%', m: '24.3%', v: 'Rs 793', n: 'About the base case' },
      { irr: '12%', ret: '18.6%', m: '30.0%', v: 'Rs 1,023', n: 'The return investors need' },
      { irr: '14%', ret: '22.4%', m: '36.2%', v: 'Rs 1,266', n: 'Between the two' },
      { irr: '16%', ret: '26.3%', m: '42.6%', v: 'Rs 1,522', n: 'Low end of guidance' },
      { irr: '17%', ret: '28.4%', m: '46.0%', v: 'Rs 1,656', n: 'Mid guidance ≈ the share price' },
      { irr: '18%', ret: '30.5%', m: '49.4%', v: 'Rs 1,792', n: 'High end of guidance' },
    ], maxHeight: 300,
  }), h('p', { class: 'desc', style: { marginTop: '8px' } }, 'The price is not irrational: it equals the value if the plant earns management\'s guided 17% IRR. But that needs a 46% EBIT margin, and the old phenol business never beat 24.7% in a full year. On 99 Indian companies, beliefs this strong came true in 18% of cases.'));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p1.el, p2.el, p3.el, p4.el, p5.el)));
  const v = d.sun_sim.value;
  draw(c1, [{ type: 'histogram', x: v, nbinsx: 70, marker: { color: v.map(() => withAlpha(C.c[0], 0.8)) }, hovertemplate: '%{x}<br>%{y} runs<extra></extra>' }],
    { xaxis: { title: { text: 'NPV to Sun, $ million' } }, yaxis: { title: { text: 'runs' } }, shapes: [vline(0, C.neg, 'dash', 'zero')], bargap: 0.02 });
  const drivers = Object.keys(R.rank.value);
  draw(c2, [
    { type: 'bar', orientation: 'h', y: drivers, x: drivers.map((x) => R.rank.value[x]), name: 'Value', marker: { color: C.c[0] } },
    { type: 'bar', orientation: 'h', y: drivers, x: drivers.map((x) => R.rank.acc1[x]), name: 'EPS, year 1', marker: { color: C.c[1] } },
  ], { barmode: 'group', margin: { l: 160 }, xaxis: { range: [-1, 1] }, shapes: [vline(0, C.faint, 'solid')] });
  const ps = d.px_sun, pn = d.px_nifty;
  const base = ps.v[0], bn = pn.v[0];
  const nMap = new Map(pn.date.map((x, i) => [x, pn.v[i]]));
  const ev = R.event?.nifty?.days ? Object.keys(R.event.nifty.days) : [];
  draw(c3, [
    line(ps.date, ps.v.map((x) => x / base * 100), 'Sun Pharma', C.c[0]),
    line(ps.date, ps.date.map((x) => (nMap.has(x) ? nMap.get(x) / bn * 100 : null)), 'NIFTY 50', C.c[3], { line: { color: C.c[3], width: 1.4 }, connectgaps: true }),
  ], { xaxis: { type: 'date' }, yaxis: { title: { text: 'rebased to 100' } }, hovermode: 'x unified', shapes: ev.map((x) => vline(x, C.accent, 'dot')),
    annotations: [{ x: ev[0], y: 1, yref: 'paper', text: 'dotted lines: deal news days (' + ev.join(', ') + ')', showarrow: false, xanchor: 'left', font: { size: 10, color: C.accent }, yanchor: 'bottom' }] });
  const dv = d.dn_sim;
  draw(c4, [{ type: 'histogram', x: dv, nbinsx: 60, marker: { color: withAlpha(C.c[4], 0.8) }, hovertemplate: 'Rs %{x}<br>%{y} runs<extra></extra>' }],
    { xaxis: { title: { text: 'value per share, Rs' } }, yaxis: { title: { text: 'runs' } }, shapes: [vline(1646.6, C.accent, 'dash', 'price Rs 1,647')], bargap: 0.02 });
}
