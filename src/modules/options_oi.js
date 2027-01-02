// Options → Open interest: where option sellers and buyers have built positions, from NSE's end-of-day option
// chains (portal/fo/opt, last 10 trading days) and the daily NIFTY and Bank Nifty statistics (portal/fo/idx_stats).
import { h, panel, kpis, table, read, chartBox, select, button } from '../lib/ui.js';
import { draw, colors, bars, line, dots } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, fmt } from '../lib/format.js';
import * as M from '../lib/math.js';

const KEY = 'finzoid-oi', RATE = 0.065;
const getS = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const putS = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...getS(), ...x })); } catch (e) { /* private mode */ } };
const IDX = ['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'NIFTYNXT50'];
const n0 = (v) => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-IN') : '–');
const lakh = (v) => (Number.isFinite(v) ? (v / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + ' lakh' : '–');

function b76(F, K, T, v, call) {
  const df = Math.exp(-RATE * T), sq = v * Math.sqrt(T), d1 = (Math.log(F / K) + 0.5 * v * v * T) / sq, d2 = d1 - sq;
  return call ? df * (F * M.normCdf(d1) - K * M.normCdf(d2)) : df * (K * M.normCdf(-d2) - F * M.normCdf(-d1));
}
function iv(px, F, K, T, call) {
  if (!(px > 0) || !(T > 0)) return null;
  if (px <= Math.exp(-RATE * T) * Math.max(call ? F - K : K - F, 0) + 1e-6) return null;
  let lo = 0.005, hi = 4; if (b76(F, K, T, hi, call) < px) return null;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (b76(F, K, T, m, call) > px) hi = m; else lo = m; }
  return (lo + hi) / 2;
}

// one expiry of one underlying on one day, by strike
function strikes(u, exp) {
  const byK = new Map();
  for (const [K, isC, cls, stl, oi, chg, v] of (u && u.x[exp]) || []) {
    if (!byK.has(K)) byK.set(K, { K });
    byK.get(K)[isC ? 'c' : 'p'] = { px: v > 0 ? cls : stl, traded: v > 0, oi, chg, v };
  }
  return [...byK.values()].sort((a, b) => a.K - b.K);
}
export function maxPain(rows) {
  let best = null, bp = Infinity;
  for (const x of rows) {
    let pain = 0;
    for (const r of rows) { if (r.c) pain += r.c.oi * Math.max(0, x.K - r.K); if (r.p) pain += r.p.oi * Math.max(0, r.K - x.K); }
    if (pain < bp) { bp = pain; best = x.K; }
  }
  return best;
}

export async function render(root, tab, params = {}) {
  const c = colors();
  const ask = decodeURIComponent(params.u || params.s || '').toUpperCase();
  if (ask) putS({ u: { NIFTY50: 'NIFTY', NIFTYBANK: 'BANKNIFTY', NIFTYFIN: 'FINNIFTY' }[ask] || ask, exp: null });
  const days = await load('portal/fo/days');
  const list = days.opt.slice();
  const s = getS();
  const day = list.includes(s.day) ? s.day : list[list.length - 1];
  const prevDay = list[list.indexOf(day) - 1] || null;
  const [ch, chPrev] = await Promise.all([load('portal/fo/opt/' + day.replace(/-/g, '')), prevDay ? load('portal/fo/opt/' + prevDay.replace(/-/g, '')).catch(() => null) : null]);
  const unds = Object.keys(ch).sort((a, b) => (IDX.includes(b) ? 1 : 0) - (IDX.includes(a) ? 1 : 0) || (IDX.indexOf(a) - IDX.indexOf(b)) || a.localeCompare(b));
  const sym = ch[s.u] ? s.u : 'NIFTY', U = ch[sym];
  const exps = Object.keys(U.x).sort();
  const dte = (e) => Math.round((Date.parse(e) - Date.parse(day)) / 864e5);
  const exp = s.exp && U.x[s.exp] ? s.exp : exps.find((e) => dte(e) >= 0) || exps[0];
  const T = Math.max(dte(exp), 0.5) / 365, S = U.S, lot = U.lot;
  const rows = strikes(U, exp), prev = chPrev && chPrev[sym] ? strikes(chPrev[sym], exp) : [];
  const prevBy = new Map(prev.map((r) => [r.K, r]));

  // forward from put-call parity at the three traded strikes nearest the price, then the ATM straddle and IV
  const fwd = (rs, S0, T0) => {
    const pr = rs.filter((r) => r.c && r.p && r.c.traded && r.p.traded).sort((a, b) => Math.abs(a.K - S0) - Math.abs(b.K - S0)).slice(0, 3);
    const fs = pr.map((r) => r.K + Math.exp(RATE * T0) * (r.c.px - r.p.px)).sort((a, b) => a - b);
    return fs.length ? fs[Math.floor(fs.length / 2)] : S0 * Math.exp(RATE * T0);
  };
  const F = fwd(rows, S, T);
  const Tp = prevDay ? Math.max(Math.round((Date.parse(exp) - Date.parse(prevDay)) / 864e5), 0.5) / 365 : null;
  const Fp = prev.length && chPrev[sym] ? fwd(prev, chPrev[sym].S, Tp) : null;
  const both = rows.filter((r) => r.c && r.p);
  const atm = both.length ? both.reduce((b, r) => (Math.abs(r.K - F) < Math.abs(b.K - F) ? r : b)) : null;
  const straddle = atm ? atm.c.px + atm.p.px : null;
  const ivs = atm ? [iv(atm.c.px, F, atm.K, T, true), iv(atm.p.px, F, atm.K, T, false)].filter((x) => x) : [];
  const atmIv = ivs.length ? ivs.reduce((a, x) => a + x, 0) / ivs.length : null;
  const cOI = rows.reduce((a, r) => a + (r.c ? r.c.oi : 0), 0), pOI = rows.reduce((a, r) => a + (r.p ? r.p.oi : 0), 0);
  const cChg = rows.reduce((a, r) => a + (r.c ? r.c.chg : 0), 0), pChg = rows.reduce((a, r) => a + (r.p ? r.p.chg : 0), 0);
  const pcr = cOI ? pOI / cOI : null, pcrPrev = cOI - cChg > 0 ? (pOI - pChg) / (cOI - cChg) : null;
  const mp = maxPain(rows);
  const topC = rows.filter((r) => r.c).sort((a, b) => b.c.oi - a.c.oi)[0], topP = rows.filter((r) => r.p).sort((a, b) => b.p.oi - a.p.oi)[0];

  // controls
  const rer = () => { root.innerHTML = ''; render(root, tab); };
  const ctl = h('div', { class: 'controls row' },
    select({ label: 'Index or stock', options: unds.map((x) => [x, x]), value: sym, onChange: (v) => { putS({ u: v, exp: null }); rer(); } }),
    select({ label: 'Expiry', options: exps.slice(0, 12).map((e) => [e, `${e} (${dte(e)} days)`]), value: exp, onChange: (v) => { putS({ exp: v }); rer(); } }),
    select({ label: 'Trading day', options: list.slice().reverse().map((d) => [d, d]), value: day, onChange: (v) => { putS({ day: v }); rer(); } }));
  const p0 = panel({ title: 'Choose the option chain', sub: `NSE end-of-day data, last ${list.length} trading days · lot size ${n0(lot)}`, span: 12 }); p0.body.append(ctl);
  const k = kpis([
    { l: `${sym} close`, v: fmt(S, 2), d: `forward for this expiry ${fmt(F, 2)}` },
    { l: 'Put-call ratio (open interest)', v: fmt(pcr, 2), d: pcrPrev ? `${fmt(pcrPrev, 2)} the day before` : 'This expiry', tip: 'Open interest of puts divided by that of calls, for this expiry. Above 1 means more puts are open than calls.' },
    { l: 'Max pain', v: n0(mp), d: `${S && mp ? ((mp / S - 1) * 100).toFixed(1) + '% from the close' : ''}`, tip: 'The expiry price at which option buyers together would get the least money back. Whether prices drift towards it is tested below.' },
    { l: 'Largest call and put open interest', v: `${n0(topC && topC.K)} / ${n0(topP && topP.K)}`, d: 'Often read as resistance and support' },
    { l: 'Expected move to expiry', v: straddle ? `±${n0(straddle)}` : '–', d: straddle ? `±${pct(straddle / S)} · price of the ${n0(atm.K)} straddle` : '', tip: 'The at-the-money call plus put costs about what the market expects the average move to be by expiry.' },
    { l: 'At-the-money implied volatility', v: atmIv ? pct(atmIv) : '–', d: atmIv ? `${pct(atmIv / Math.sqrt(252), 2)} a day` : '' },
  ]);
  // strikes near the price
  const win = rows.filter((r) => Math.abs(r.K / S - 1) <= (IDX.includes(sym) ? 0.07 : 0.15) && ((r.c && r.c.oi) || (r.p && r.p.oi)));
  const ks = win.map((r) => r.K), cv = (f) => win.map((r) => (r.c ? f(r.c) / lot : 0)), pv = (f) => win.map((r) => (r.p ? f(r.p) / lot : 0));
  const p1 = panel({ title: 'Open interest by strike', sub: 'Contracts open at the close', span: 12 }), c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Change in open interest since the day before', sub: 'Contracts added (above zero) or closed (below zero)', span: 12 }), c2 = chartBox(); p2.body.append(c2);
  const vl = (x, col, text, side = 'left') => ({ type: 'line', x0: x, x1: x, yref: 'paper', y0: 0, y1: 1, line: { color: col, width: 1.5, dash: 'dot' }, label: { text, textposition: 'end', textangle: 0, xanchor: side, yanchor: 'top', padding: 4, font: { size: 11, color: col } } });
  // what each strike's change means. The premium alone misleads, because it falls every day as expiry nears and moves
  // with the index; the change in the option's implied volatility removes both, so it is used for the reading.
  const build = [];
  for (const r of rows) for (const side of ['c', 'p']) {
    const x = r[side], y = prevBy.get(r.K) && prevBy.get(r.K)[side]; if (!x || !y || !x.traded || !y.traded || !x.chg || !Fp) continue;
    const call = side === 'c', v1 = iv(x.px, F, r.K, T, call), v0 = iv(y.px, Fp, r.K, Tp, call);
    if (!v1 || !v0) continue;
    const dv = v1 - v0, up = dv > 0, add = x.chg > 0;
    build.push({ K: r.K, side: call ? 'Call' : 'Put', chg: x.chg / lot, oi: x.oi / lot, px: x.px, dp: x.px - y.px, dv: dv * 100,
      what: add ? (up ? 'Long build-up: buyers adding' : 'Short build-up: sellers adding') : up ? 'Short covering: sellers closing' : 'Long unwinding: buyers closing' });
  }
  build.sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg));
  const p3 = panel({ title: 'Biggest changes, and what they usually mean', sub: prevDay ? `Against ${prevDay}; the reading uses the change in implied volatility, explained below` : 'Needs the day before', span: 12, flush: true });
  p3.body.append(build.length ? table({ columns: [{ key: 'K', label: 'Strike', num: true, fmt: n0 }, { key: 'side', label: 'Type' }, { key: 'chg', label: 'Change in contracts', num: true, fmt: (v) => (v > 0 ? '+' : '') + n0(v) }, { key: 'oi', label: 'Open contracts', num: true, fmt: n0 },
    { key: 'px', label: 'Premium', num: true, fmt: (v) => fmt(v, 2) }, { key: 'dp', label: 'Premium change', num: true, fmt: (v) => (v > 0 ? '+' : '') + fmt(v, 2) }, { key: 'dv', label: 'Implied vol change, points', num: true, fmt: (v) => (v > 0 ? '+' : '') + fmt(v, 2) }, { key: 'what', label: 'Reading' }], rows: build.slice(0, 20), maxHeight: 420 }) : h('p', { class: 'faint', style: { padding: '12px' } }, 'No earlier day to compare with.'));
  // open interest across expiries
  const p4 = panel({ title: 'Open interest by expiry', sub: 'Calls and puts, all strikes', span: 6 }), c4 = chartBox(); p4.body.append(c4);
  const ex8 = exps.slice(0, 8), tot = (e, isC) => (U.x[e] || []).reduce((a, r) => a + (r[1] === isC ? r[4] : 0), 0) / lot;
  // the smile of this expiry
  const p5 = panel({ title: 'Implied volatility by strike', sub: 'Out-of-the-money options, which trade most', span: 6 }), c5 = chartBox(); p5.body.append(c5);
  const smile = win.map((r) => { const o = r.K >= F ? r.c : r.p; return o && o.traded ? [r.K, iv(o.px, F, r.K, T, r.K >= F)] : null; }).filter((x) => x && x[1]);
  root.append(h('div', { class: 'grid' }, p0.el, h('div', { class: 's12' }, k), p1.el, p2.el, p3.el, p4.el, p5.el));
  const shapes = [vl(S, c.text, 'Close', mp && mp > S ? 'right' : 'left'), ...(mp ? [vl(mp, c.accent, 'Max pain', mp > S ? 'left' : 'right')] : [])];
  draw(c1, [bars(ks, cv((o) => o.oi), 'Calls', c.neg), bars(ks, pv((o) => o.oi), 'Puts', c.pos)], { barmode: 'group', bargap: 0.15, shapes, xaxis: { title: { text: 'Strike' } }, yaxis: { title: { text: 'Contracts' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 } });
  draw(c2, [bars(ks, cv((o) => o.chg), 'Calls', c.neg), bars(ks, pv((o) => o.chg), 'Puts', c.pos)], { barmode: 'group', bargap: 0.15, shapes: [vl(S, c.text, 'Close')], xaxis: { title: { text: 'Strike' } }, yaxis: { title: { text: 'Contracts' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
  draw(c4, [bars(ex8, ex8.map((e) => tot(e, 1)), 'Calls', c.neg), bars(ex8, ex8.map((e) => tot(e, 0)), 'Puts', c.pos)], { barmode: 'group', xaxis: { type: 'category' }, yaxis: { title: { text: 'Contracts' } }, legend: { orientation: 'h', y: -0.25 } });
  if (smile.length > 2) draw(c5, [line(smile.map((x) => x[0]), smile.map((x) => x[1] * 100), 'Implied volatility', c.accent, { mode: 'lines+markers' })], { shapes: [vl(S, c.text, 'Close')], xaxis: { title: { text: 'Strike' } }, yaxis: { title: { text: '% a year' } }, showlegend: false });
  else c5.replaceWith(h('p', { class: 'faint' }, 'Too few traded strikes for this expiry.'));

  // does max pain predict the expiry close? NIFTY and Bank Nifty over the last year
  const st = await load('portal/fo/idx_stats').catch(() => null);
  const test = st ? ['NIFTY', 'BANKNIFTY'].map((ix) => {
    const R2 = st.filter((r) => r[1] === ix), spotOn = new Map(R2.map((r) => [r[0], r[2]]));
    const cases = R2.filter((r) => r[9] && spotOn.has(r[9]) && r[9] > r[0] && r[4]).map((r) => { const e = spotOn.get(r[9]); return { d: r[0], days: Math.round((Date.parse(r[9]) - Date.parse(r[0])) / 864e5), spot: r[2], mp: r[4], end: e, errMp: Math.abs(r[4] - e) / r[2], errSpot: Math.abs(r[2] - e) / r[2], toward: Math.sign(r[4] - r[2]) === Math.sign(e - r[2]) && r[4] !== r[2] }; });
    return { ix, cases };
  }).filter((x) => x.cases.length > 20) : [];
  if (test.length) {
    const p6 = panel({ title: 'Does max pain predict where the index closes at expiry?', sub: 'Every trading day of the last year: max pain of the nearest expiry, against where the index closed on that expiry day', span: 12 });
    const kk = test.map(({ ix, cases }) => {
      const closer = cases.filter((x) => x.errMp < x.errSpot).length, tw = cases.filter((x) => x.toward).length;
      const avg = (f) => cases.reduce((a, x) => a + f(x), 0) / cases.length;
      return [{ l: `${ix}: max pain nearer the expiry close than the day's close was`, v: `${closer} of ${cases.length}`, d: `${pct(closer / cases.length, 0)} of days`, tone: closer / cases.length > 0.55 ? 'pos' : '' },
        { l: `${ix}: index moved towards max pain`, v: pct(tw / cases.length, 0), d: 'of days when they differed' },
        { l: `${ix}: average miss`, v: `${pct(avg((x) => x.errMp), 2)} vs ${pct(avg((x) => x.errSpot), 2)}`, d: 'using max pain, against using the day\'s close' }];
    }).flat();
    const c6 = chartBox();
    p6.body.append(kpis(kk), c6, h('p', { class: 'faint' }, 'Each dot is one day: how far max pain was from the close that day (across) and how far the index then moved by expiry (up), both in % of the price. If prices were pulled towards max pain, the dots would lie along the rising diagonal.'));
    root.querySelector('.grid').append(p6.el);
    draw(c6, test.map(({ ix, cases }, i) => dots(cases.map((x) => ((x.mp / x.spot) - 1) * 100), cases.map((x) => ((x.end / x.spot) - 1) * 100), ix, i ? c.c[2] : c.accent, { marker: { size: 6, opacity: 0.7 }, text: cases.map((x) => x.d), hovertemplate: '%{text}<br>max pain %{x:.1f}% away<br>moved %{y:.1f}% by expiry<extra></extra>' })).concat([line([-6, 6], [-6, 6], 'Pulled fully to max pain', c.muted, { line: { dash: 'dot', width: 1, color: c.muted } })]),
      { xaxis: { title: { text: 'Max pain minus the close, % of the close' }, range: [-6, 6] }, yaxis: { title: { text: 'Move to expiry, %' } }, legend: { orientation: 'h', y: -0.2 } });
  }
  root.querySelector('.grid').append(h('div', { class: 's12' }, read(
    '<b>How to read open interest.</b> Open interest is the number of contracts still open at the close. A large number of open calls at a strike is often read as a ceiling, because option sellers there lose money if the price rises through it; a large number of open puts is often read as a floor. These are habits of reading, not rules: sellers adjust, and the data is from the close, not live.',
    'The readings in the change table use each option\'s implied volatility against the day before. A premium falls every day as expiry comes closer and rises or falls with the index, so the premium change alone would label almost every option as sellers adding in an expiry week. Implied volatility takes out both effects. More contracts with higher implied volatility suggests buyers were paying up to open them; more contracts with lower implied volatility suggests sellers were pushing to write them. Treat the labels as rough: the data is from the close, and the same contract can be opened by a buyer and a seller at once.',
    'Data: NSE F&amp;O bhavcopy, end of day. Untraded options use NSE\'s settlement price. Nothing here is advice to trade. SEBI\'s studies found that about nine in ten individual traders in equity futures and options lost money in recent years.')));
}
