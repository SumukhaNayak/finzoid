// Market Risk Desk, Options and Greeks: strategy builder on the NIFTY with every Black-Scholes-Merton Greek up to third
// order, Greek profiles across price, time and volatility, P&L heatmaps and a Taylor-series P&L attribution.
import { h, panel, chartBox, kpis, slider, select, button, table, read, numInput } from '../lib/ui.js';
import { draw, colors, line, bars, vline, hline } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { fmt, pct, rs, int } from '../lib/format.js';
import { GREEKS, position } from '../lib/greeks.js';

const range = (n, a, b) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
const sci = (v) => (v == null || !Number.isFinite(v) ? '–' : v === 0 ? '0' : Math.abs(v) >= 100 ? int(v) : Math.abs(v) >= 0.01 ? fmt(v, Math.abs(v) >= 1 ? 2 : 4) : v.toFixed(Math.min(12, 2 - Math.floor(Math.log10(Math.abs(v))))));

export async function options(root) {
  const d = await load('market');
  const C = colors();
  const spot0 = Math.round(d.series['NIFTY 50'].filter((x) => x != null).at(-1));
  const vix0 = d.series['INDIA VIX'].filter((x) => x != null).at(-1);
  let lot0 = 65, lotDay = null; // NIFTY lot size from the latest NSE option chain
  try { const days = await load('portal/fo/days'); lotDay = days.opt[days.opt.length - 1]; const ch = await load('portal/fo/opt/' + lotDay.replace(/-/g, '')); if (ch.NIFTY && ch.NIFTY.lot) lot0 = ch.NIFTY.lot; } catch (e) { lotDay = null; }
  const st = { S: spot0, vol: +(vix0 / 100).toFixed(3), r: 0.065, q: 0.012, days: 30, lot: lot0, greek: 'gamma', dS: -3, dV: 2, dt: 5 };
  const round = (x) => Math.round(x / 50) * 50;
  const PRE = {
    'Long straddle': () => [['C', 1, round(st.S)], ['P', 1, round(st.S)]],
    'Short straddle': () => [['C', -1, round(st.S)], ['P', -1, round(st.S)]],
    'Long call': () => [['C', 1, round(st.S)]],
    'Long put': () => [['P', 1, round(st.S)]],
    'Bull call spread': () => [['C', 1, round(st.S)], ['C', -1, round(st.S * 1.04)]],
    'Bear put spread': () => [['P', 1, round(st.S)], ['P', -1, round(st.S * 0.96)]],
    'Iron condor': () => [['P', 1, round(st.S * 0.94)], ['P', -1, round(st.S * 0.97)], ['C', -1, round(st.S * 1.03)], ['C', 1, round(st.S * 1.06)]],
    'Protective put': () => [['F', 1, 0], ['P', 1, round(st.S * 0.97)]],
    'Covered call': () => [['F', 1, 0], ['C', -1, round(st.S * 1.03)]],
    'Collar': () => [['F', 1, 0], ['P', 1, round(st.S * 0.96)], ['C', -1, round(st.S * 1.04)]],
    'Butterfly': () => [['C', 1, round(st.S * 0.97)], ['C', -2, round(st.S)], ['C', 1, round(st.S * 1.03)]],
    'Short strangle': () => [['P', -1, round(st.S * 0.95)], ['C', -1, round(st.S * 1.05)]],
    'Risk reversal': () => [['P', -1, round(st.S * 0.96)], ['C', 1, round(st.S * 1.04)]],
  };
  let legs = PRE['Long straddle']();
  const pos = (S, T, dv = 0) => position(legs, S, Math.max(T, 0), st.r, st.q, Math.max(0.01, st.vol + dv), st.lot);
  const G = Object.fromEntries(GREEKS.map((g) => [g.k, g]));
  const disp = (o, k) => o[k] * G[k].scale;

  const k1 = kpis([]), k2 = kpis([]);
  const legBox = h('div', { class: 'stack', style: { gap: '6px' } });
  const greekSel = select({ label: 'Greek for the charts', options: GREEKS.map((g) => [g.k, g.name]), value: st.greek, onChange: (v) => { st.greek = v; upd(); } });
  const ctrl = h('div', { class: 'controls row' },
    select({ label: 'Strategy', options: Object.keys(PRE), value: 'Long straddle', onChange: (v) => { legs = PRE[v](); drawLegs(); upd(); } }),
    numInput({ label: 'NIFTY spot', value: st.S, onChange: (v) => { st.S = v; upd(); } }),
    slider({ label: 'Implied volatility', min: 0.05, max: 0.6, step: 0.005, value: st.vol, fmt: (v) => pct(v, 1), onInput: (v) => { st.vol = v; upd(); } }),
    slider({ label: 'Days to expiry', min: 1, max: 365, value: st.days, onInput: (v) => { st.days = v; upd(); } }),
    slider({ label: 'Interest rate', min: 0, max: 0.12, step: 0.0025, value: st.r, fmt: (v) => pct(v, 2), onInput: (v) => { st.r = v; upd(); } }),
    slider({ label: 'Dividend yield', min: 0, max: 0.05, step: 0.001, value: st.q, fmt: (v) => pct(v, 1), onInput: (v) => { st.q = v; upd(); } }),
    numInput({ label: 'Lot size', value: st.lot, onChange: (v) => { st.lot = v; upd(); } }));
  const p0 = panel({ title: 'Option strategy builder', sub: 'Black–Scholes–Merton, European, NIFTY', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: `Spot and volatility start at the latest NIFTY close (${spot0.toLocaleString('en-IN')}) and India VIX (${vix0}%). "Index" is a long futures-like position. Every figure is for the whole position in rupees; the lot size starts at NSE's NIFTY lot (${lot0}${lotDay ? `, from the option chain of ${lotDay}` : ''}). Theory: Black and Scholes (1973), Merton (1973); higher-order Greeks follow Haug (2007). Implementation: Sumukha K Nayak.` }), ctrl, h('hr', { class: 'sep' }), legBox);
  const p1 = panel({ title: 'Profit and loss against the NIFTY level', badge: 'live', span: 7 }), c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Greek profile across the NIFTY level', sub: 'today, half-way and one day before expiry', span: 5, actions: [greekSel] }), c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'The chosen Greek as expiry comes closer', sub: 'at spot and 5% either side', span: 6 }), c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'The chosen Greek across implied volatility', sub: 'at spot and 5% either side, today', span: 6 }), c4 = chartBox(); p4.body.append(c4);
  const p5 = panel({ title: 'Profit and loss: NIFTY level against implied volatility', sub: 'after the days set below', span: 6 }), c5 = chartBox('tall'); p5.body.append(c5);
  const p6 = panel({ title: 'The chosen Greek: NIFTY level against days to expiry', span: 6 }), c6 = chartBox('tall'); p6.body.append(c6);
  const attrCtl = h('div', { class: 'controls row' },
    slider({ label: 'NIFTY move', min: -15, max: 15, step: 0.5, value: st.dS, fmt: (v) => (v > 0 ? '+' : '') + v + '%', onInput: (v) => { st.dS = v; upd(); } }),
    slider({ label: 'Implied volatility change', min: -15, max: 15, step: 0.5, value: st.dV, fmt: (v) => (v > 0 ? '+' : '') + v + ' pts', onInput: (v) => { st.dV = v; upd(); } }),
    slider({ label: 'Days passed', min: 0, max: 60, step: 1, value: st.dt, onInput: (v) => { st.dt = v; upd(); } }));
  const p7 = panel({ title: 'Where the profit or loss would come from', sub: 'Taylor expansion with each Greek against full repricing', span: 12 });
  const c7 = chartBox(), attrTxt = h('div');
  p7.body.append(attrCtl, h('div', { class: 'grid' }, h('div', { class: 's7' }, c7), h('div', { class: 's5' }, attrTxt)));
  const p8 = panel({ title: 'Every Greek, by leg and for the position', sub: 'display units in the Unit column', span: 12, flush: true, cls: 'wrapcells' }), tBox = h('div'); p8.body.append(tBox);
  root.append(h('div', { class: 'stack' }, k1, k2, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el, p4.el, p5.el, p6.el, p7.el, p8.el)));

  function drawLegs() {
    legBox.innerHTML = '';
    legs.forEach((L, i) => {
      const t = select({ options: [['C', 'Call'], ['P', 'Put'], ['F', 'Index']], value: L[0], onChange: (v) => { L[0] = v; upd(); } });
      t.style.width = '120px'; t.style.flex = 'none';
      const q = h('input', { type: 'number', value: L[1], step: 1, style: { width: '80px' } }); q.addEventListener('change', () => { L[1] = +q.value; upd(); });
      const s = h('input', { type: 'number', value: L[2], step: 50, style: { width: '110px' } }); s.addEventListener('change', () => { L[2] = +s.value; upd(); });
      legBox.append(h('div', { class: 'row-flex' }, h('span', { class: 'faint small', style: { width: '44px' } }, `Leg ${i + 1}`), t, h('span', { class: 'small muted' }, 'qty'), q, h('span', { class: 'small muted' }, 'strike'), s,
        button('Remove', () => { legs.splice(i, 1); drawLegs(); upd(); }, 'sm')));
    });
    legBox.append(h('div', {}, button('+ Add leg', () => { legs.push(['C', 1, round(st.S)]); drawLegs(); upd(); }, 'sm')));
  }

  let busy = false;
  async function upd() {
    if (busy) return; busy = true;
    try { await render(); } finally { busy = false; }
  }
  async function render() {
    const T = st.days / 365, S = st.S, g = st.greek, gn = G[g].name;
    const now = pos(S, T);
    const xs = range(161, S * 0.8, S * 1.2);
    const cost = now.price;
    const atExp = xs.map((x) => (pos(x, 0).price - cost));
    const today = xs.map((x) => (pos(x, T).price - cost));
    const half = xs.map((x) => (pos(x, T / 2).price - cost));
    const be = []; for (let i = 1; i < xs.length; i++) if (Math.sign(atExp[i]) !== Math.sign(atExp[i - 1])) be.push(xs[i - 1] + (xs[i] - xs[i - 1]) * (-atExp[i - 1]) / (atExp[i] - atExp[i - 1]));
    const tone = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
    k1.update([
      { l: 'Net premium', v: rs(Math.abs(cost - legs.filter((x) => x[0] === 'F').reduce((a, x) => a + x[1] * st.lot * S, 0))), d: cost > 0 ? 'paid' : 'received' },
      { l: 'Delta', v: fmt(now.delta, 1), d: `index units · Rs ${int(now.delta * S * 0.01)} per 1% move` },
      { l: 'Gamma', v: sci(now.gamma), d: `cash gamma Rs ${int(now.gamma * S * S * 1e-4 * 0.5)} for a 1% move` },
      { l: 'Vega', v: rs(disp(now, 'vega')), d: 'per 1 vol point', tone: tone(now.vega) },
      { l: 'Theta', v: rs(disp(now, 'theta')), d: 'per calendar day', tone: tone(now.theta) },
      { l: 'Rho', v: rs(disp(now, 'rho')), d: 'per 1% interest rate' },
      { l: 'Breakevens at expiry', v: be.length ? be.map((b) => int(b)).join(' / ') : '–' },
    ]);
    k2.update([
      { l: 'Vanna', v: sci(disp(now, 'vanna')), d: 'delta per 1 vol point' },
      { l: 'Volga', v: rs(disp(now, 'volga')), d: 'vega per 1 vol point' },
      { l: 'Charm', v: sci(disp(now, 'charm')), d: 'delta lost or gained per day' },
      { l: 'Veta', v: rs(disp(now, 'veta')), d: 'vega per day' },
      { l: 'Speed', v: sci(now.speed), d: 'gamma per point' },
      { l: 'Zomma', v: sci(disp(now, 'zomma')), d: 'gamma per vol point' },
      { l: 'Color', v: sci(disp(now, 'color')), d: 'gamma per day' },
      { l: 'Epsilon', v: rs(disp(now, 'epsilon')), d: 'per 1% dividend yield' },
    ]);
    const dash = (col, w = 1.4, dd) => ({ line: { color: col, width: w, dash: dd } });
    await draw(c1, [
      line(xs, atExp, 'At expiry', C.c[1], dash(C.c[1], 2)),
      line(xs, half, `${Math.round(st.days / 2)} days left`, C.c[2], dash(C.c[2], 1.4, 'dot')),
      line(xs, today, 'Today', C.c[0], dash(C.c[0], 2)),
    ], { xaxis: { title: { text: 'NIFTY at valuation date' } }, yaxis: { title: { text: 'P&L, Rs' } }, hovermode: 'x unified', shapes: [hline(0, C.faint, 'solid'), vline(S, C.text2, 'dot', 'spot')], legend: { orientation: 'h', y: -0.2 } });
    const T1 = 1 / 365;
    await draw(c2, [
      line(xs, xs.map((x) => disp(pos(x, T), g)), `${st.days} days left`, C.c[0], dash(C.c[0], 2)),
      line(xs, xs.map((x) => disp(pos(x, T / 2), g)), `${Math.round(st.days / 2)} days left`, C.c[2], dash(C.c[2], 1.4, 'dot')),
      ...(st.days > 2 ? [line(xs, xs.map((x) => disp(pos(x, T1), g)), '1 day left', C.c[1], dash(C.c[1], 1.2, 'dash'))] : []),
    ], { xaxis: { title: { text: 'NIFTY' } }, yaxis: { title: { text: `${gn}, ${G[g].unit}` } }, hovermode: 'x unified', shapes: [hline(0, C.faint, 'solid'), vline(S, C.text2, 'dot')], legend: { orientation: 'h', y: -0.2 } });
    const dd = range(80, Math.max(1, st.days * 2), 1);
    await draw(c3, [-0.05, 0, 0.05].map((m, i) => line(dd, dd.map((x) => disp(pos(S * (1 + m), x / 365), g)), m ? `NIFTY ${m > 0 ? '+' : '−'}5%` : 'At spot', [C.c[3], C.c[0], C.c[2]][i])),
      { xaxis: { title: { text: 'Days to expiry' }, autorange: 'reversed' }, yaxis: { title: { text: gn } }, hovermode: 'x unified', shapes: [hline(0, C.faint, 'solid')], legend: { orientation: 'h', y: -0.25 } });
    const vv = range(60, 0.05, 0.6);
    await draw(c4, [-0.05, 0, 0.05].map((m, i) => line(vv.map((x) => x * 100), vv.map((x) => disp(pos(S * (1 + m), T, x - st.vol), g)), m ? `NIFTY ${m > 0 ? '+' : '−'}5%` : 'At spot', [C.c[3], C.c[0], C.c[2]][i])),
      { xaxis: { title: { text: 'Implied volatility, %' } }, yaxis: { title: { text: gn } }, hovermode: 'x unified', shapes: [hline(0, C.faint, 'solid'), vline(st.vol * 100, C.text2, 'dot', 'now')], legend: { orientation: 'h', y: -0.25 } });
    // heatmaps
    const hx = range(41, S * 0.85, S * 1.15), hv = range(31, Math.max(0.03, st.vol - 0.15), st.vol + 0.15);
    const Tl = Math.max(0, (st.days - st.dt) / 365);
    const zP = hv.map((v) => hx.map((x) => pos(x, Tl, v - st.vol).price - cost));
    const zmax = Math.max(...zP.flat().map(Math.abs)) || 1;
    const div = [[0, C.neg], [0.5, C.panel2 || '#222'], [1, C.pos]];
    await draw(c5, [{ type: 'heatmap', x: hx, y: hv.map((v) => v * 100), z: zP, colorscale: div, zmin: -zmax, zmax, zmid: 0, colorbar: { title: { text: 'Rs' }, thickness: 10 }, hovertemplate: 'NIFTY %{x:,.0f}<br>vol %{y:.1f}%<br>P&L Rs %{z:,.0f}<extra></extra>' }],
      { xaxis: { title: { text: `NIFTY after ${st.dt} day${st.dt === 1 ? '' : 's'}` } }, yaxis: { title: { text: 'Implied volatility, %' } }, shapes: [vline(S, C.text2, 'dot'), hline(st.vol * 100, C.text2, 'dot')] });
    const hd = range(30, 1, Math.max(5, st.days * 1.5));
    const zG = hd.map((t) => hx.map((x) => disp(pos(x, t / 365), g)));
    const gmax = Math.max(...zG.flat().map(Math.abs)) || 1;
    await draw(c6, [{ type: 'heatmap', x: hx, y: hd, z: zG, colorscale: div, zmin: -gmax, zmax: gmax, zmid: 0, colorbar: { title: { text: gn }, thickness: 10 }, hovertemplate: 'NIFTY %{x:,.0f}<br>%{y:.0f} days<br>%{z:.4g}<extra></extra>' }],
      { xaxis: { title: { text: 'NIFTY' } }, yaxis: { title: { text: 'Days to expiry' } }, shapes: [vline(S, C.text2, 'dot')] });
    // Taylor attribution
    const dS = S * st.dS / 100, dv = st.dV / 100, dtY = Math.min(st.dt, st.days) / 365;
    const terms = [
      ['Delta', now.delta * dS], ['Gamma', 0.5 * now.gamma * dS * dS], ['Vega', now.vega * dv], ['Theta', now.theta * dtY],
      ['Vanna', now.vanna * dS * dv], ['Volga', 0.5 * now.volga * dv * dv], ['Charm', now.charm * dS * dtY], ['Speed', now.speed * dS ** 3 / 6], ['Veta', now.veta * dv * dtY],
    ];
    const taylor = terms.reduce((a, t) => a + t[1], 0);
    const full = pos(S + dS, T - dtY, dv).price - cost;
    const first = terms.slice(0, 4).reduce((a, t) => a + t[1], 0);
    await draw(c7, [bars([...terms.map((t) => t[0]), 'Sum of terms', 'Full repricing'], [...terms.map((t) => t[1]), taylor, full], 'Rs', [...terms.map((t) => (t[1] >= 0 ? C.pos : C.neg)), C.accent, C.text2])],
      { yaxis: { title: { text: 'Rs' } }, showlegend: false, shapes: [hline(0, C.faint, 'solid')] });
    attrTxt.innerHTML = '';
    attrTxt.append(read(`If the NIFTY moves <b>${st.dS > 0 ? '+' : ''}${st.dS}%</b> (${int(dS)} points), implied volatility changes <b>${st.dV > 0 ? '+' : ''}${st.dV} points</b> and <b>${Math.min(st.dt, st.days)} days</b> pass, full repricing gives <b>${rs(full)}</b>.`,
      `Delta, gamma, vega and theta alone explain ${rs(first)}; adding vanna, volga, charm, speed and veta gives ${rs(taylor)}, leaving ${rs(full - taylor)} unexplained. The cross terms matter most for large moves, short-dated options and big volatility changes: that is why desks track them.`,
      'Each bar is one term of the Taylor series: delta × move, ½ gamma × move², vega × vol change, theta × time, vanna × move × vol change, ½ volga × vol change², charm × move × time, speed × move³ / 6, veta × vol change × time.'));
    // table
    const T0 = T;
    const legRows = legs.map((L, i) => {
      if (L[0] === 'F') { const o = { name: `Leg ${i + 1}: index × ${L[1]}` }; for (const gg of GREEKS) o[gg.k] = gg.k === 'delta' ? L[1] * st.lot : 0; return o; }
      const o = position([L], S, T0, st.r, st.q, st.vol, st.lot);
      return { name: `Leg ${i + 1}: ${L[1] > 0 ? 'buy' : 'sell'} ${Math.abs(L[1])} ${L[0] === 'C' ? 'call' : 'put'} ${int(L[2])}`, ...Object.fromEntries(GREEKS.map((gg) => [gg.k, o[gg.k]])) };
    });
    const rows = GREEKS.map((gg) => ({ g: gg.name, unit: gg.unit, ...Object.fromEntries(legRows.map((L, i) => ['l' + i, L[gg.k] * gg.scale])), tot: now[gg.k] * gg.scale, text: gg.text }));
    tBox.innerHTML = '';
    tBox.append(table({ columns: [{ key: 'g', label: 'Greek', nosort: true }, { key: 'unit', label: 'Unit', nosort: true }, ...legRows.map((L, i) => ({ key: 'l' + i, label: L.name, num: true, nosort: true, fmt: sci })),
      { key: 'tot', label: 'Position', num: true, nosort: true, fmt: sci, cls: (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '') }, { key: 'text', label: 'What it measures', nosort: true }], rows, maxHeight: 0 }));
  }
  drawLegs(); upd();
}
