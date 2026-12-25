// Options strategy builder on real NSE closing prices. Legs are priced from the day's option chain; each leg's implied
// volatility is backed out with Black (1976) on the forward from put-call parity, and the position is revalued with it.
import { h, panel, kpis, table, read, chartBox, select, numInput, button } from '../lib/ui.js';
import { draw } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, fmt, int } from '../lib/format.js';
import { getMe, setMe } from '../lib/store.js';
import * as M from '../lib/math.js';

const rerender = () => window.dispatchEvent(new CustomEvent('finzoid-rerender'));
const getO = () => ({ u: 'NIFTY', exp: null, pre: 'straddle', legs: null, ahead: 0, ...(getMe().deskOpt || {}) });
const setO = (p) => setMe({ deskOpt: { ...getO(), ...p } });
const R = 0.065;

export function b76(F, K, T, v, call) {
  if (!(T > 0) || !(v > 0)) return Math.max(call ? F - K : K - F, 0);
  const df = Math.exp(-R * T), sq = v * Math.sqrt(T), d1 = (Math.log(F / K) + 0.5 * v * v * T) / sq, d2 = d1 - sq;
  return call ? df * (F * M.normCdf(d1) - K * M.normCdf(d2)) : df * (K * M.normCdf(-d2) - F * M.normCdf(-d1));
}
function ivOf(px, F, K, T, call) {
  if (!(px > 0) || !(T > 0)) return null;
  const intr = Math.exp(-R * T) * Math.max(call ? F - K : K - F, 0);
  if (px <= intr + 1e-6) return null;
  const f = (v) => b76(F, K, T, v, call) - px;
  if (f(4) < 0) return null;
  const v = M.bisect(f, 0.005, 4, 1e-7);
  return isFinite(v) ? v : null;
}

const PRE = {
  long_call: ['Long call', (a) => [['C', 1, a(0)]]],
  long_put: ['Long put', (a) => [['P', 1, a(0)]]],
  bull_call: ['Bull call spread', (a) => [['C', 1, a(0)], ['C', -1, a(1)]]],
  bear_put: ['Bear put spread', (a) => [['P', 1, a(0)], ['P', -1, a(-1)]]],
  straddle: ['Long straddle', (a) => [['C', 1, a(0)], ['P', 1, a(0)]]],
  short_straddle: ['Short straddle', (a) => [['C', -1, a(0)], ['P', -1, a(0)]]],
  strangle: ['Long strangle', (a) => [['C', 1, a(1)], ['P', 1, a(-1)]]],
  short_strangle: ['Short strangle', (a) => [['C', -1, a(1)], ['P', -1, a(-1)]]],
  condor: ['Iron condor', (a) => [['P', 1, a(-1.5)], ['P', -1, a(-0.75)], ['C', -1, a(0.75)], ['C', 1, a(1.5)]]],
  ironfly: ['Iron butterfly', (a) => [['P', 1, a(-1)], ['P', -1, a(0)], ['C', -1, a(0)], ['C', 1, a(1)]]],
  fly: ['Call butterfly', (a) => [['C', 1, a(-0.5)], ['C', -2, a(0)], ['C', 1, a(0.5)]]],
  covered: ['Covered call', (a) => [['F', 1, 0], ['C', -1, a(0.5)]]],
  protect: ['Protective put', (a) => [['F', 1, 0], ['P', 1, a(-0.5)]]],
  custom: ['Custom', null],
};

export async function options(root, c, params = {}) {
  if (params.u) setO({ u: decodeURIComponent(params.u).toUpperCase(), exp: null, legs: null });
  const O = getO();
  const days = await load('portal/fo/days');
  const day = days.opt[days.opt.length - 1];
  const chain = await load('portal/fo/opt/' + day.replace(/-/g, ''));
  const unds = Object.keys(chain).sort((a, b) => (['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY'].includes(a) ? -1 : 0) - (['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY'].includes(b) ? -1 : 0) || a.localeCompare(b));
  const sym = chain[O.u] ? O.u : 'NIFTY';
  const u = chain[sym];
  const exps = Object.keys(u.x).sort();
  const dte = (e) => Math.round((Date.parse(e) - Date.parse(day)) / 864e5);
  const exp = O.exp && u.x[O.exp] ? O.exp : exps.find((e) => dte(e) >= 7) || exps[0];
  const T = Math.max(dte(exp), 0.5) / 365, S = u.S, lot = u.lot;

  // the chain by strike; untraded options use NSE's settlement price
  const byK = new Map();
  for (const [K, isC, cls, stl, oi, , v] of u.x[exp]) {
    if (!byK.has(K)) byK.set(K, { K });
    byK.get(K)[isC ? 'c' : 'p'] = { px: v > 0 ? cls : stl, traded: v > 0, oi, v };
  }
  const rows = [...byK.values()].sort((a, b) => a.K - b.K);
  const pair = rows.filter((r) => r.c && r.p && r.c.traded && r.p.traded).sort((a, b) => Math.abs(a.K - S) - Math.abs(b.K - S)).slice(0, 3);
  const Fs = pair.map((r) => r.K + Math.exp(R * T) * (r.c.px - r.p.px)).sort((a, b) => a - b);
  const F = Fs.length ? Fs[Math.floor(Fs.length / 2)] : S * Math.exp(R * T);
  const carry = Math.log(F / S) / T;
  rows.forEach((r) => { if (r.c) r.c.iv = ivOf(r.c.px, F, r.K, T, true); if (r.p) r.p.iv = ivOf(r.p.px, F, r.K, T, false); });
  const both = rows.filter((r) => r.c && r.p && r.c.px > 0 && r.p.px > 0);
  const atm = (both.length ? both : rows).reduce((b, r) => (Math.abs(r.K - F) < Math.abs(b.K - F) ? r : b));
  const atmIv = [atm.c && atm.c.iv, atm.p && atm.p.iv].filter((x) => x);
  const sig = atmIv.length ? atmIv.reduce((a, x) => a + x, 0) / atmIv.length : 0.15;
  const sT = sig * Math.sqrt(T);
  // a strike about k standard deviations from the forward, never the ATM one unless k = 0
  const ks = both.length ? both.map((r) => r.K) : rows.map((r) => r.K);
  const at = (k) => {
    if (k === 0) return atm.K;
    const tgt = F * Math.exp(k * sT);
    let best = ks.reduce((b, K) => (Math.abs(K - tgt) < Math.abs(b - tgt) ? K : b), ks[0]);
    if (best === atm.K) { const i = ks.indexOf(best); best = ks[Math.min(ks.length - 1, Math.max(0, i + (k > 0 ? 1 : -1)))]; }
    return best;
  };
  const legs = (O.legs && O.u === sym && O.exp === exp ? O.legs : (PRE[O.pre] && PRE[O.pre][1] ? PRE[O.pre][1](at) : PRE.straddle[1](at))).map(([t, q, K]) => [t, q, K]);

  // the real futures price for this expiry, when NSE has one; otherwise the parity forward
  let futPx = F, futNote = 'parity forward';
  try {
    const fr = (await load('portal/fo/fut/' + sym)).find((r) => r[0] === day);
    if (fr) for (const j of [2, 7, 12]) if (fr[j] === exp && fr[j + 1]) { futPx = fr[j + 1]; futNote = 'futures close'; }
  } catch (e) { /* index without futures file */ }

  const L = legs.map(([t, q, K]) => {
    if (t === 'F') return { t, q, K: 0, px: futPx, iv: null, traded: true };
    const r = byK.get(K), o = r && (t === 'C' ? r.c : r.p);
    return { t, q, K, px: o ? o.px : null, iv: o && o.iv ? o.iv : sig, ivOwn: !!(o && o.iv), traded: !!(o && o.traded), oi: o ? o.oi : 0 };
  });
  const ok = L.every((x) => x.px != null);
  // value of the whole position at underlying x with tau years left (tau = 0 is expiry), in rupees, net of what was paid
  const value = (x, tau, dv = 0) => L.reduce((s, g) => {
    if (g.px == null) return s;
    const Fx = x * Math.exp(carry * tau);
    const v = g.t === 'F' ? (tau > 0 ? Fx : x) : tau > 0 ? b76(Fx, g.K, tau, g.iv + dv, g.t === 'C') : Math.max(g.t === 'C' ? x - g.K : g.K - x, 0);
    return s + g.q * lot * (v - g.px);
  }, 0);
  const prem = L.filter((g) => g.t !== 'F').reduce((s, g) => s + g.q * lot * (g.px || 0), 0);
  const upSlope = L.reduce((s, g) => s + (g.t === 'C' || g.t === 'F' ? g.q : 0), 0);
  // payoff at expiry on a fine grid from 0 to 3 times the forward
  const NG = 3000, gx = Array.from({ length: NG + 1 }, (_, i) => (3 * F * i) / NG);
  for (const g of L) if (g.K > 0 && g.K < 3 * F) gx.push(g.K); // payoffs bend exactly at the strikes
  gx.sort((a, b) => a - b);
  const gy = gx.map((x) => value(x, 0));
  const be = [];
  for (let i = 1; i < gx.length; i++) if ((gy[i - 1] < 0 && gy[i] >= 0) || (gy[i - 1] >= 0 && gy[i] < 0)) be.push(gx[i - 1] + (gx[i] - gx[i - 1]) * (-gy[i - 1]) / (gy[i] - gy[i - 1]));
  const maxP = upSlope > 0 ? Infinity : Math.max(...gy), maxL = upSlope < 0 ? -Infinity : Math.min(...gy);
  // risk-neutral chance of a profit at expiry, lognormal around the forward with the ATM implied volatility
  let pop = 0;
  for (let i = 1; i < gx.length; i++) {
    const a = gx[i - 1], b = gx[i];
    const pa = a > 0 ? M.normCdf((Math.log(a / F) + 0.5 * sT * sT) / sT) : 0, pb = M.normCdf((Math.log(b / F) + 0.5 * sT * sT) / sT);
    if ((gy[i - 1] + gy[i]) / 2 > 0) pop += pb - pa;
  }
  // Greeks by small bumps, for the whole position
  // Greeks by central bumps on full repricing (each leg keeps its own implied volatility), for the whole position.
  // Units: delta per point, gamma per point, vega per vol point, theta per day, vanna delta per vol point,
  // volga vega per vol point, charm delta per day, speed gamma per point, zomma gamma per vol point, color gamma per day.
  const greekAt = (x, tau) => {
    const hS = x * 0.002, hv = 0.01, dT = 1 / 365, tl = Math.max(tau - dT, 1e-6);
    const V = (xx, tt, dv = 0) => value(xx, Math.max(tt, 1e-6), dv);
    const v0 = V(x, tau), up = V(x + hS, tau), dn = V(x - hS, tau);
    const dl = (tt, dv = 0) => (V(x + hS, tt, dv) - V(x - hS, tt, dv)) / (2 * hS);
    const gm = (xx, tt, dv = 0) => (V(xx + hS, tt, dv) - 2 * V(xx, tt, dv) + V(xx - hS, tt, dv)) / (hS * hS);
    const vg = (tt, dv = 0) => (V(x, tt, dv + hv) - V(x, tt, dv - hv)) / 2;
    const g0 = gm(x, tau);
    return {
      delta: (up - dn) / (2 * hS), gamma: g0, vega: vg(tau), theta: V(x, tl) - v0,
      vanna: (dl(tau, hv) - dl(tau, -hv)) / 2, volga: vg(tau, hv / 2) - vg(tau, -hv / 2), charm: dl(tl) - dl(tau),
      speed: (gm(x + hS, tau) - gm(x - hS, tau)) / (2 * hS), zomma: (gm(x, tau, hv) - gm(x, tau, -hv)) / 2, color: gm(x, tl) - g0,
      veta: vg(tl) - vg(tau),
    };
  };
  const GK = greekAt(S, T), { delta, gamma, vega, theta } = GK;

  // ---- controls
  const save = (p) => { setO(p); rerender(); };
  const saveLegs = (nl) => save({ u: sym, exp, legs: nl, pre: 'custom' });
  const ctl = h('div', { class: 'plab-goal' },
    select({ label: 'Underlying', options: unds, value: sym, onChange: (v) => save({ u: v, exp: null, legs: null }) }),
    select({ label: 'Expiry', options: exps.map((e) => [e, `${e} (${dte(e)} days)`]), value: exp, onChange: (v) => save({ exp: v, legs: null }) }),
    select({ label: 'Strategy', options: Object.entries(PRE).map(([k, [l]]) => [k, l]), value: O.legs && O.pre === 'custom' ? 'custom' : O.pre, onChange: (v) => save({ pre: v, legs: v === 'custom' ? legs : null }) }),
    numInput({ label: 'Show value after (days)', value: Math.min(O.ahead, dte(exp) - 1), step: 1, onChange: (v) => save({ ahead: Math.max(0, Math.min(dte(exp) - 1, Math.round(v))) }) }));

  const strikeOpts = (t) => rows.filter((r) => (t === 'C' ? r.c : r.p)).map((r) => [r.K, fmt(r.K, r.K % 1 ? 1 : 0)]);
  const legRows = L.map((g, i) => ({ ...g, i }));
  const pL = panel({ title: 'Legs', sub: `lot size ${int(lot)} · prices are NSE closing prices on ${day}`, span: 12, flush: true,
    actions: [button('Add a leg', () => saveLegs([...legs, ['C', 1, atm.K]]), 'sm')] });
  pL.body.append(table({ columns: [
    { key: 'q', label: 'Side', nosort: true, fmt: (v, r) => select({ options: [[1, 'Buy'], [-1, 'Sell']], value: Math.sign(v), onChange: (x) => { const nl = legs.slice(); nl[r.i] = [r.t, Math.abs(r.q) * +x, r.K]; saveLegs(nl); } }) },
    { key: 't', label: 'Type', nosort: true, fmt: (v, r) => select({ options: [['C', 'Call'], ['P', 'Put'], ['F', 'Futures']], value: v, onChange: (x) => { const nl = legs.slice(); nl[r.i] = [x, r.q, x === 'F' ? 0 : r.K || atm.K]; saveLegs(nl); } }) },
    { key: 'K', label: 'Strike', nosort: true, fmt: (v, r) => (r.t === 'F' ? `${futNote}` : select({ options: strikeOpts(r.t), value: v, onChange: (x) => { const nl = legs.slice(); nl[r.i] = [r.t, r.q, +x]; saveLegs(nl); } })) },
    { key: 'q', label: 'Lots', nosort: true, fmt: (v, r) => { const i = h('input', { type: 'number', min: 1, step: 1, value: Math.abs(v), class: 'plab-w', 'aria-label': 'Lots' }); i.addEventListener('change', () => { const nl = legs.slice(); nl[r.i] = [r.t, Math.sign(r.q) * Math.max(1, Math.round(+i.value || 1)), r.K]; saveLegs(nl); }); return i; } },
    { key: 'px', label: 'Price', num: true, nosort: true, fmt: (v, r) => (v == null ? 'not listed' : fmt(v, 2) + (r.traded ? '' : ' *')) },
    { key: 'iv', label: 'Implied vol', num: true, nosort: true, fmt: (v, r) => (r.t === 'F' ? '' : pct(v, 1) + (r.ivOwn ? '' : ' (ATM)')) },
    { key: 'oi', label: 'Open interest', num: true, nosort: true, fmt: (v, r) => (r.t === 'F' ? '' : int(v)) },
    { key: 'i', label: '', nosort: true, fmt: (v) => button('Remove', () => saveLegs(legs.filter((_, j) => j !== v)), 'sm ghost') }],
  rows: legRows, maxHeight: 0 }));

  const money = (v) => (!isFinite(v) ? 'Unlimited' : 'Rs ' + int(Math.abs(v)));
  const k = kpis([
    { l: prem >= 0 ? 'Net premium paid' : 'Net premium received', v: 'Rs ' + int(Math.abs(prem)), d: `${fmt(Math.abs(prem) / lot, 2)} a unit` },
    { l: 'Most it can make', v: money(maxP), tone: 'pos', d: 'at expiry' }, { l: 'Most it can lose', v: money(maxL), tone: 'neg', d: 'at expiry' },
    { l: 'Breakeven at expiry', v: be.length ? be.map((x) => fmt(x, 0)).join(' and ') : 'none', d: be.length ? be.map((x) => (x / S - 1 >= 0 ? '+' : '') + pct(x / S - 1, 1)).join(', ') + ' from spot' : '' },
    { l: 'Chance of a profit', v: pct(pop, 0), d: 'risk-neutral, at expiry' },
  ]);
  const k2 = kpis([
    { l: 'Delta', v: (delta >= 0 ? '+' : '') + int(delta), d: `units of ${sym}; Rs ${int(delta * S)} of exposure` },
    { l: 'Gamma', v: (gamma >= 0 ? '+' : '') + fmt(gamma * S * 0.01, 1), d: 'change in delta for a 1% move' },
    { l: 'Vega', v: 'Rs ' + int(vega), d: 'for 1 point more implied volatility' },
    { l: 'Theta', v: 'Rs ' + int(theta), d: 'value lost or gained in one day' },
    { l: 'Underlying', v: fmt(S, 2), d: `forward ${fmt(F, 2)} · ATM implied vol ${pct(sig, 1)}` },
  ]);
  const g4 = (v) => (Math.abs(v) >= 100 ? int(v) : fmt(v, Math.abs(v) >= 1 ? 2 : 4));
  const k3 = kpis([
    { l: 'Vanna', v: g4(GK.vanna), d: 'change in delta for 1 vol point' },
    { l: 'Volga', v: 'Rs ' + (Math.abs(GK.volga) < 100 ? fmt(GK.volga, 1) : int(GK.volga)), d: 'change in vega for 1 vol point' },
    { l: 'Charm', v: g4(GK.charm), d: 'change in delta over one day' },
    { l: 'Veta', v: 'Rs ' + (Math.abs(GK.veta) < 100 ? fmt(GK.veta, 1) : int(GK.veta)), d: 'change in vega over one day' },
    { l: 'Speed', v: g4(GK.speed * S * 0.01), d: 'change in gamma for a 1% move' },
    { l: 'Zomma', v: g4(GK.zomma), d: 'change in gamma for 1 vol point' },
    { l: 'Color', v: g4(GK.color), d: 'change in gamma over one day' },
    { l: 'Cash gamma', v: 'Rs ' + int(0.5 * gamma * (S * 0.01) ** 2), d: 'profit from gamma on a 1% move' },
  ]);
  const GSEL = [['delta', 'Delta'], ['gamma', 'Gamma'], ['vega', 'Vega'], ['theta', 'Theta'], ['vanna', 'Vanna'], ['volga', 'Volga'], ['charm', 'Charm'], ['speed', 'Speed'], ['zomma', 'Zomma'], ['color', 'Color'], ['veta', 'Veta']];
  const gsel = O.greek || 'gamma';
  const pG = panel({ title: 'Greek profile across the underlying', sub: 'today and half-way to expiry, each leg at its own implied volatility', span: 12,
    actions: [select({ options: GSEL, value: gsel, onChange: (v) => save({ greek: v }) })] });
  const cg = chartBox(); pG.body.append(cg);
  const ah = Math.min(O.ahead, dte(exp) - 1);
  const pC = panel({ title: `${PRE[O.legs && O.pre === 'custom' ? 'custom' : O.pre] ? PRE[O.legs && O.pre === 'custom' ? 'custom' : O.pre][0] : 'Strategy'} on ${sym}, ${exp}`, sub: `profit or loss in rupees · solid: at expiry · dashed: ${ah ? `after ${ah} day${ah > 1 ? 's' : ''}` : 'today'}, if implied volatility stays the same · shaded: one standard deviation`, span: 12 });
  const cc = chartBox('tall'); pC.body.append(cc);
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, k), pC.el, h('div', { class: 's12' }, k2), h('div', { class: 's12' }, k3), pG.el, pL.el, h('div', { class: 's12' }, read(
    `<b>How the numbers are made.</b> Each option is priced at its NSE closing price on ${day}; a star marks a strike with no trades that day, priced at NSE's settlement price. Implied volatility comes from Black (1976) on the forward price implied by put-call parity (${fmt(F, 2)}), and each leg keeps its own implied volatility when the position is revalued before expiry.`,
    `<b>Chance of a profit</b> uses a lognormal spread of prices around the forward with the at-the-money implied volatility. These are risk-neutral odds: they are what option prices imply, not a forecast. Real outcomes differ because of the volatility risk premium (implied volatility has usually been above what followed; see Market Today) and the skew.`,
    `<b>Not included:</b> brokerage, STT and other charges, margin (selling options needs SPAN and exposure margin set by NSE), early assignment (index and stock options in India are European), and the fact that you may not get the closing price for a large order. Nothing here is a recommendation.`))));

  if (!ok) { cc.append(h('p', { class: 'desc' }, 'One of the legs has no price for this expiry. Pick another strike.')); return; }
  const lo = Math.max(0, F * Math.exp(-3.5 * sT)), hi = F * Math.exp(3.5 * sT);
  const xs = Array.from({ length: 301 }, (_, i) => lo + (hi - lo) * i / 300);
  for (const K of legs.map((g) => g[2]).filter((K) => K > lo && K < hi)) xs.push(K);
  xs.sort((a, b) => a - b);
  const yE = xs.map((x) => value(x, 0)), yN = xs.map((x) => value(x, Math.max(T - ah / 365, 1e-6)));
  await draw(cc, [
    { type: 'scatter', mode: 'lines', x: xs, y: yE, name: 'At expiry', line: { color: c.accent, width: 2 }, hovertemplate: '%{x:,.0f}: Rs %{y:,.0f}<extra>at expiry</extra>' },
    { type: 'scatter', mode: 'lines', x: xs, y: yN, name: ah ? `After ${ah} days` : 'Today', line: { color: c.c[1], width: 1.5, dash: 'dash' }, hovertemplate: '%{x:,.0f}: Rs %{y:,.0f}<extra></extra>' },
    { type: 'scatter', mode: 'markers', x: be.filter((x) => x > lo && x < hi), y: be.filter((x) => x > lo && x < hi).map(() => 0), name: 'Breakeven', marker: { size: 9, color: c.text, symbol: 'diamond' }, hovertemplate: 'Breakeven %{x:,.0f}<extra></extra>' },
  ], {
    hovermode: 'x unified', xaxis: { title: { text: `${sym} at the time` } }, yaxis: { title: { text: 'Rs' }, zeroline: true, zerolinecolor: c.line2 }, legend: { orientation: 'h', y: -0.18 },
    shapes: [{ type: 'rect', x0: F * Math.exp(-sT), x1: F * Math.exp(sT), yref: 'paper', y0: 0, y1: 1, fillcolor: c.accent, opacity: 0.06, line: { width: 0 }, layer: 'below' },
      { type: 'line', x0: S, x1: S, yref: 'paper', y0: 0, y1: 1, line: { color: c.text2, dash: 'dot', width: 1 } }],
    annotations: [{ x: S, yref: 'paper', y: 1, text: 'spot ' + fmt(S, 0), showarrow: false, yanchor: 'bottom', font: { size: 10, color: c.text2 } }],
  });
  const gx2 = Array.from({ length: 121 }, (_, i) => lo + (hi - lo) * i / 120);
  await draw(cg, [
    { type: 'scatter', mode: 'lines', x: gx2, y: gx2.map((x) => greekAt(x, T)[gsel]), name: 'Today', line: { color: c.accent, width: 2 } },
    { type: 'scatter', mode: 'lines', x: gx2, y: gx2.map((x) => greekAt(x, Math.max(T / 2, 1 / 365))[gsel]), name: 'Half-way to expiry', line: { color: c.c[0], width: 1.5, dash: 'dash' } },
  ], { hovermode: 'x unified', xaxis: { title: { text: sym } }, yaxis: { title: { text: GSEL.find((g) => g[0] === gsel)[1] } }, legend: { orientation: 'h', y: -0.2 },
    shapes: [{ type: 'line', x0: S, x1: S, yref: 'paper', y0: 0, y1: 1, line: { color: c.text2, dash: 'dot', width: 1 } }] });
}
