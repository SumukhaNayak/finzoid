// Paper Trading: practise trading Indian and US stocks with virtual money, real end-of-day prices and real charges.
// Orders fill only at a closing price that appears AFTER the order is placed, so nobody can trade on a known price.
import { h, panel, kpis, table, button, read, chartBox, seg, downloadCSV } from '../lib/ui.js';
import { draw, colors, line } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, spct, fmt } from '../lib/format.js';
import { getMe, setMe } from '../lib/store.js';
import * as E from '../lib/pengine.js';
import { ready as liveReady, quote, sessionHours, timeLabel } from '../lib/live.js';

export const meta = {
  title: 'Paper Trading',
  sub: 'Trade Indian and US stocks with virtual money at real closing prices, with real charges. No real money, no tips.',
  tabs: [['trade', 'Trade'], ['history', 'History and results'], ['rules', 'Rules and charges']],
};

const MK = {
  in: { name: 'India (NSE)', cur: 'Rs', cash0: 1000000, bench: 'NIFTY50', benchName: 'NIFTY 50' },
  us: { name: 'US (NYSE, Nasdaq)', cur: '$', cash0: 10000, bench: 'SPY', benchName: 'S&P 500 (SPY)' },
};
const money = (m, v, d = 0) => (v == null || !isFinite(v) ? '–' : (m === 'us' ? '$' : 'Rs ') + Number(v).toLocaleString(m === 'us' ? 'en-US' : 'en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }));

// ------------------------------------------------------------------ market data
const usCache = new Map();
let usMetaP = null;
function usMeta() { if (!usMetaP) usMetaP = Promise.all([load('us/index'), load('us/cal')]).then(([i, cal]) => ({ rows: i.rows, cal, date: i.date })); return usMetaP; }
async function usMap(t) {
  if (!usCache.has(t)) usCache.set(t, (async () => { const [{ cal }, r] = await Promise.all([usMeta(), load('us/px/' + t)]); const m = new Map(); r.c.forEach((c, i) => { const v = r.a[i] ?? c; if (v != null) m.set(cal[i], v); }); return m; })());
  return usCache.get(t);
}
async function market(m) {
  await liveReady();
  if (m === 'us') {
    const U = await usMeta();
    return addLive(m, { cal: U.cal, last: U.date, list: U.rows.map((r) => ({ t: r.t, n: r.n, s: r.s })), name: (t) => (U.rows.find((r) => r.t === t) || {}).n || t, map: usMap });
  }
  const M = await E.meta();
  const list = M.stocks.filter((s) => s.g !== 'Index' && s.t !== 'USDINR').map((s) => ({ t: s.t, n: s.n, s: s.s }));
  return addLive(m, { cal: M.cal, last: M.cal[M.cal.length - 1], list, name: (t) => (M.byId.get(t) || {}).name || t, map: E.priceMap });
}

// Delayed intraday prices, when they are newer than the last close: used for valuing holdings and for filling
// orders at the first price published after the order. map() stays closes only.
function addLive(m, D) {
  const id = (t) => (m === 'us' ? 'US:' + t : t);
  const lq = quote(id(MK[m].bench));
  const liveDate = lq && lq.date > D.last ? lq.date : null;
  const mapLive = async (t) => {
    const mp = await D.map(t), q = quote(id(t));
    if (!liveDate || !q || q.date !== liveDate) return mp;
    const m2 = new Map(mp); m2.set(liveDate, q.p); return m2;
  };
  return { ...D, liveDate, liveLabel: liveDate ? timeLabel(lq.ts, m) : null, quote: (t) => quote(id(t)), mapLive, calLive: liveDate ? [...D.cal, liveDate] : D.cal, lastLive: liveDate || D.last };
}
const hits = (o, c) => o.type === 'market' || (o.type === 'limit' && (o.side === 'buy' ? c <= o.lim : c >= o.lim)) || (o.type === 'stop' && c <= o.lim);

// ------------------------------------------------------------------ charges
export function charges(m, side, value, q) {
  if (m === 'us') {
    const sec = side === 'sell' ? value * 27.8e-6 : 0, taf = side === 'sell' ? Math.min(0.000166 * q, 8.3) : 0;
    return { total: sec + taf, parts: { 'SEC fee': sec, 'FINRA TAF': taf, Commission: 0 } };
  }
  const stt = 0.001 * value, stamp = side === 'buy' ? 0.00015 * value : 0, exch = 0.0000307 * value, sebi = 0.000001 * value, gst = 0.18 * (exch + sebi), dp = side === 'sell' ? 15.34 : 0;
  return { total: stt + stamp + exch + sebi + gst + dp, parts: { STT: stt, 'Stamp duty': stamp, 'Exchange fee': exch, 'SEBI fee': sebi, GST: gst, 'DP charge': dp, Brokerage: 0 } };
}

// ------------------------------------------------------------------ account state
const blankAcct = (m, created) => ({ cash0: MK[m].cash0, cash: MK[m].cash0, pos: {}, orders: [], fills: [], created, rej: [] });
function getPaper() { const p = getMe().paper; return p && p.in && p.us ? p : { v: 1, mode: 'next', in: null, us: null }; }
const savePaper = (p) => setMe({ paper: p });

// Fill pending orders against closes that appeared after each order was placed.
async function settle(m, A, D) {
  let changed = false;
  for (const o of A.orders.slice()) {
    const px = await D.map(o.t);
    const after = D.cal.filter((d) => d > o.placed);
    let fillD = null, fillPx = null;
    for (const d of after) {
      const c = px.get(d); if (c == null) continue;
      if (hits(o, c)) { fillD = d; fillPx = c; break; }
    }
    // during a session: the first delayed intraday price that appeared after the order was placed
    const q = !fillD && D.liveDate ? D.quote(o.t) : null;
    if (q && q.date === D.liveDate && q.date > o.placed) {
      const t0 = Date.parse(o.ts) / 1000;
      for (let j = 0; j < q.c.length; j++) {
        const end = q.e0 + 60 * q.m[j] + 300, c = q.c[j];
        if (end <= t0 || c == null || end > Date.now() / 1000) continue;
        if (hits(o, c)) { fillD = q.date; fillPx = c; break; }
      }
    }
    if (fillD) { exec(m, A, o, fillD, fillPx); changed = true; }
    else if (after.length >= 30) { A.orders = A.orders.filter((x) => x.id !== o.id); A.rej.push({ ...o, why: 'expired after 30 trading days', d: D.last }); changed = true; }
  }
  return changed;
}
function exec(m, A, o, d, px) {
  A.orders = A.orders.filter((x) => x.id !== o.id);
  const value = px * o.q, fee = charges(m, o.side, value, o.q).total;
  const held = A.pos[o.t];
  if (o.side === 'buy') {
    if (value + fee > A.cash + 1e-6) { A.rej.push({ ...o, why: `not enough cash at the fill price ${fmt(px, 2)}`, d }); return; }
    A.cash -= value + fee;
    const q0 = held ? held.q : 0, a0 = held ? held.avg : 0;
    A.pos[o.t] = { q: q0 + o.q, avg: (q0 * a0 + value + fee) / (q0 + o.q) };
    A.fills.push({ id: o.id, t: o.t, side: 'buy', q: o.q, px, fee, d, instant: !!o.instant });
  } else {
    if (!held || held.q < o.q - 1e-9) { A.rej.push({ ...o, why: 'not enough shares to sell', d }); return; }
    A.cash += value - fee;
    const pnl = (px - held.avg) * o.q - fee;
    held.q -= o.q; if (held.q < 1e-9) delete A.pos[o.t];
    A.fills.push({ id: o.id, t: o.t, side: 'sell', q: o.q, px, fee, d, pnl, instant: !!o.instant });
  }
}

// Value of the account on every trading day since it was opened.
async function curve(m, A, D) {
  const days = D.calLive.filter((d) => d >= A.created);
  const ts = [...new Set(A.fills.map((f) => f.t))];
  const maps = new Map(await Promise.all(ts.map(async (t) => [t, await D.mapLive(t)])));
  const bm = await D.mapLive(MK[m].bench);
  let cash = A.cash0; const q = {}; const out = [];
  const byDay = new Map(); A.fills.forEach((f) => { if (!byDay.has(f.d)) byDay.set(f.d, []); byDay.get(f.d).push(f); });
  const lastPx = {};
  for (const d of days) {
    for (const f of byDay.get(d) || []) { if (f.side === 'buy') { cash -= f.px * f.q + f.fee; q[f.t] = (q[f.t] || 0) + f.q; } else { cash += f.px * f.q - f.fee; q[f.t] -= f.q; } }
    let v = cash;
    for (const [t, n] of Object.entries(q)) { const p = maps.get(t).get(d); if (p != null) lastPx[t] = p; v += n * (lastPx[t] || 0); }
    out.push([d, v, bm.get(d) ?? null]);
  }
  return out;
}

export async function render(root, tab, params = {}) {
  const c = colors();
  if (params.m === 'in' || params.m === 'us') setMe({ paperMk: params.m });
  pre = params.s ? String(params.s).toUpperCase() : null;
  const P = getPaper();
  const mkSel = getMe().paperMk || 'in';
  const D = await market(mkSel);
  for (const m of ['in', 'us']) if (!P[m]) { const Dm = m === mkSel ? D : await market(m); P[m] = blankAcct(m, Dm.last); }
  const changed = await settle(mkSel, P[mkSel], D);
  if (changed) savePaper(P);
  if (!getMe().paper) savePaper(P);
  const top = h('div', { class: 'plab-strip' }, h('span', { class: 'faint' }, 'Market:'),
    seg({ options: [['in', 'India · Rs 10 lakh'], ['us', 'US · $10,000']], value: mkSel, onChange: (v) => { setMe({ paperMk: v }); rerender(); } }),
    h('span', { class: 'grow' }), h('span', { class: 'faint' }, D.liveDate ? `Prices: delayed, ${D.liveDate} ${D.liveLabel}` : `Prices: close of ${D.last}`),
    seg({ options: [['next', 'Realistic fills'], ['instant', 'Practice fills']], value: P.mode, onChange: (v) => { const p = getPaper(); p.mode = v; savePaper(p); rerender(); } }));
  root.append(top);
  if (tab === 'history') return history(root, mkSel, P, D, c);
  if (tab === 'rules') return rules(root);
  return trade(root, mkSel, P, D, c);
}
const rerender = () => window.dispatchEvent(new CustomEvent('finzoid-rerender'));
let pre = null; // symbol passed in the link, e.g. from search

// ------------------------------------------------------------------ Trade
async function trade(root, m, P, D, c) {
  const A = P[m];
  const held = Object.keys(A.pos);
  const maps = new Map(await Promise.all(held.map(async (t) => [t, await D.mapLive(t)])));
  const lastOf = (mp) => { const v = [...mp.values()]; return [v[v.length - 1], v[v.length - 2]]; };
  const rows = held.map((t) => {
    const [px, prev] = lastOf(maps.get(t)); const p = A.pos[t];
    const old = A.fills.some((f) => f.t === t && f.side === 'buy' && f.d < D.lastLive); // the day's move counts only for shares held before the day began
    return { t, n: D.name(t), q: p.q, avg: p.avg, px, val: p.q * px, pnl: (px - p.avg) * p.q, ret: px / p.avg - 1, day: old ? (px - prev) * p.q : 0, d1: px / prev - 1 };
  });
  const inv = rows.reduce((a, r) => a + r.val, 0), V = A.cash + inv, day = rows.reduce((a, r) => a + r.day, 0);
  rows.forEach((r) => (r.w = r.val / V));
  const bm = await D.mapLive(MK[m].bench);
  const b0 = bm.get(D.cal.find((d) => d >= A.created)), b1 = lastOf(bm)[0];
  const k = kpis([
    { l: 'Account value', v: money(m, V), d: `started with ${money(m, A.cash0)}` },
    { l: 'Total profit or loss', v: money(m, V - A.cash0), d: spct(V / A.cash0 - 1, 2), tone: V >= A.cash0 ? 'pos' : 'neg' },
    { l: D.liveDate ? 'Today so far' : 'Last day', v: money(m, day), d: inv ? spct(day / (inv - day), 2) + ' on holdings' : 'no holdings', tone: day >= 0 ? 'pos' : 'neg' },
    { l: 'Cash', v: money(m, A.cash), d: `${pct(A.cash / V, 0)} of the account` },
    { l: `${MK[m].benchName} since you started`, v: b0 && b1 ? spct(b1 / b0 - 1, 2) : '–', d: `account opened ${A.created}` },
  ]);

  // order ticket
  const dl = h('datalist', { id: 'pt-list-' + m }, ...D.list.map((s) => h('option', { value: s.t }, `${s.n} · ${s.s}`)));
  const iS = h('input', { type: 'search', list: 'pt-list-' + m, placeholder: m === 'us' ? 'Symbol, e.g. AAPL' : 'Symbol, e.g. INFY', 'aria-label': 'Symbol' });
  const iQ = h('input', { type: 'number', min: 1, step: 1, placeholder: 'Quantity', 'aria-label': 'Quantity' });
  const iL = h('input', { type: 'number', min: 0, step: 'any', placeholder: 'Price', 'aria-label': 'Limit or stop price', disabled: true });
  let side = 'buy', type = 'market';
  const sSide = seg({ options: [['buy', 'Buy'], ['sell', 'Sell']], value: side, onChange: (v) => { side = v; tk.dataset.side = v; preview(); } });
  sSide.classList.add('pt-side');
  const sType = seg({ options: [['market', 'Market'], ['limit', 'Limit'], ['stop', 'Stop-loss']], value: type, onChange: (v) => { type = v; iL.disabled = v === 'market'; if (v === 'stop' && side !== 'sell') sSide.querySelectorAll('button')[1].click(); preview(); } });
  const info = h('div', { class: 'pt-info' });
  const msg = h('div', { class: 'pt-msg' });
  let curPx = null;
  const tk = h('div', { class: 'pt-ticket', 'data-side': side });
  const goBtn = button('Buy', () => place(), 'primary pt-go');
  const preview = async () => {
    const t = iS.value.trim().toUpperCase(); const q = Math.floor(+iQ.value || 0);
    goBtn.textContent = `${side === 'buy' ? 'Buy' : 'Sell'}${q ? ' ' + q : ''}${D.list.some((s) => s.t === t) ? ' ' + t : ''}${type === 'market' ? ' at market' : type === 'limit' ? ' with a limit' : ' on a stop'}`;
    if (!D.list.some((s) => s.t === t)) { info.textContent = t ? 'Pick a symbol from the list.' : `${D.list.length} symbols available. Start typing a name or symbol.`; curPx = null; return; }
    const mp = await D.mapLive(t); const [px, prev] = lastOf(mp); curPx = px;
    const lq = D.quote(t), isLive = D.liveDate && lq && lq.date === D.liveDate;
    const ref = type === 'market' ? px : +iL.value || px; const val = ref * q, ch = q ? charges(m, side, val, q) : { total: 0 };
    info.innerHTML = '';
    info.append(h('div', {}, h('b', {}, D.name(t)), ` · ${isLive ? `delayed price at ${timeLabel(lq.ts, m)}` : 'last close'} ${money(m, px, 2)} (${spct(px / prev - 1, 2)})`, m === 'in' ? h('a', { class: 'pt-an', href: `#/stock/analyse?s=${encodeURIComponent(t)}` }, ' · analyse it') : null),
      q ? h('div', {}, `${side === 'buy' ? 'Cost' : 'Proceeds'} about ${money(m, val, 0)} + charges ${money(m, ch.total, 2)}` + (side === 'buy' ? ` · cash after ${money(m, A.cash - val - ch.total)}` : ` · you hold ${A.pos[t] ? A.pos[t].q : 0}`)) : null,
      h('div', { class: 'faint' }, P.mode === 'instant' ? `Practice fill: executes now at the ${isLive ? 'latest delayed price' : 'last close'}.` : type === 'market' ? (sessionOn() ? 'Fills at the first delayed price published after your order, during this session.' : 'Fills at the first price of the next session that appears after your order (an intraday price, or the close if no intraday price is saved).') : type === 'limit' ? `Fills at the first close ${side === 'buy' ? 'at or below' : 'at or above'} your price, within 30 trading days.` : 'Sells at the first close at or below your price, within 30 trading days.'));
  };
  [iS, iQ, iL].forEach((x) => x.addEventListener('input', preview));
  if (pre) { iS.value = pre; pre = null; }
  const place = async () => {
    const t = iS.value.trim().toUpperCase(); const q = Math.floor(+iQ.value || 0);
    if (!D.list.some((s) => s.t === t)) { msg.textContent = 'Pick a symbol from the list.'; return; }
    if (q < 1) { msg.textContent = 'Enter a quantity of at least 1.'; return; }
    if (type !== 'market' && !(+iL.value > 0)) { msg.textContent = 'Enter a price for a limit or stop-loss order.'; return; }
    const p = getPaper(); const Acc = p[m];
    const reserved = Acc.orders.filter((o) => o.t === t && o.side === 'sell').reduce((a, o) => a + o.q, 0);
    if (side === 'sell' && (!Acc.pos[t] || Acc.pos[t].q - reserved < q)) { msg.textContent = `You can sell at most ${Acc.pos[t] ? Acc.pos[t].q - reserved : 0} shares of ${t}.`; return; }
    if (side === 'buy' && curPx && curPx * q > Acc.cash) { msg.textContent = `Not enough cash: about ${money(m, curPx * q)} needed, ${money(m, Acc.cash)} available.`; return; }
    // An order placed after a session has ended waits for the next session, so it can never fill at a price already known.
    const ended = D.liveDate && Date.now() / 1000 > sessionHours(m, D.liveDate)[1];
    const o = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t, side, q, type, lim: type === 'market' ? null : +iL.value, placed: ended ? D.liveDate : D.last, ts: new Date().toISOString() };
    if (p.mode === 'instant' && type === 'market') { o.instant = true; const mp = await D.mapLive(t); exec(m, Acc, o, D.lastLive, lastOf(mp)[0]); }
    else Acc.orders.push(o);
    savePaper(p); rerender();
  };
  function sessionOn() { if (!D.liveDate) return false; const [a, b] = sessionHours(m, D.liveDate); const now = Date.now() / 1000; return now >= a && now <= b; }
  const pT = panel({ title: 'Order ticket', span: 5 });
  pT.el.classList.add('pt-panel');
  const fld = (label, el) => h('label', { class: 'pt-f' }, h('span', {}, label), el);
  const no = String(A.fills.length + A.orders.length + 1).padStart(4, '0');
  tk.append(h('div', { class: 'pt-tk-h' }, h('span', {}, `No. ${no}`), h('span', {}, `${MK[m].name} · ${money(m, A.cash)} cash`)),
    sSide, fld('Symbol', iS), dl, fld('Order type', sType), h('div', { class: 'pt-row' }, fld('Quantity', iQ), fld('Limit or stop price', iL)),
    h('div', { class: 'pt-tear' }), info, goBtn, msg);
  pT.body.append(tk);
  preview();

  // an empty account suggests a few well-known places to start; a click fills the ticket
  function emptyBook() {
    const picks = (m === 'us' ? [['SPY', 'the S&P 500 index fund'], ['AAPL', 'Apple'], ['MSFT', 'Microsoft'], ['NVDA', 'Nvidia']]
      : [['NIFTYBEES', 'the NIFTY 50 in one ETF'], ['RELIANCE', 'Reliance Industries'], ['HDFCBANK', 'HDFC Bank'], ['TCS', 'Tata Consultancy Services']]).filter(([t]) => D.list.some((x) => x.t === t));
    return h('div', { class: 'pt-empty' },
      h('h4', {}, 'Your book is empty.'),
      h('p', {}, `You have ${money(m, A.cash)} of practice money. Fill in the ticket, or start with one of these:`),
      h('div', { class: 'pt-picks' }, ...picks.map(([t, n]) => h('button', { type: 'button', onclick: () => { iS.value = t; if (!iQ.value) iQ.value = 10; preview(); iQ.focus(); } }, h('b', {}, t), h('span', {}, n)))),
      h('p', { class: 'faint' }, m === 'us' ? 'Orders fill at a real later price, with the SEC and FINRA fees a US sale pays (commission taken as zero). Nothing here is real money.' : 'Orders fill at a real later price, with the STT, stamp duty, exchange fees and GST a delivery trade in India pays (brokerage taken as zero). Nothing here is real money.'));
  }
  const pP = panel({ title: 'Holdings', span: 7, flush: true, actions: rows.length ? [h('a', { class: 'btn sm', href: '#/plab/risk', onclick: () => { setMe({ lab: { ...(getMe().lab || {}), h: rows.map((r) => ({ id: (m === 'us' ? 'US:' : '') + r.t, w: +(r.w * 100).toFixed(1) })) } }); } }, 'Analyse in Portfolio')] : [] });
  pP.body.append(rows.length ? table({ columns: [{ key: 't', label: 'Symbol' }, { key: 'q', label: 'Qty', num: true }, { key: 'avg', label: 'Avg cost', num: true, fmt: (v) => fmt(v, 2) }, { key: 'px', label: 'Last', num: true, fmt: (v) => fmt(v, 2) },
    { key: 'val', label: 'Value', num: true, fmt: (v) => money(m, v) }, { key: 'pnl', label: 'P&L', num: true, fmt: (v) => money(m, v), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'ret', label: 'Return', num: true, fmt: (v) => spct(v), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'd1', label: '1 day', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v, 0) },
    { key: 'x', label: '', nosort: true, fmt: (v, r) => h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { iS.value = r.t; iQ.value = r.q; side = 'sell'; sSide.querySelectorAll('button')[1].click(); preview(); iS.scrollIntoView({ block: 'center' }); } }, 'Sell') }],
    rows: rows.map((r) => ({ ...r, x: '' })), maxHeight: 0, initialSort: ['val', -1] }) : emptyBook());

  const pO = panel({ title: 'Open orders', span: 12, flush: true });
  pO.body.append(A.orders.length ? table({ columns: [{ key: 'placed', label: 'Placed after close of' }, { key: 't', label: 'Symbol' }, { key: 'side', label: 'Side' }, { key: 'type', label: 'Type' }, { key: 'q', label: 'Qty', num: true }, { key: 'lim', label: 'Price', num: true, fmt: (v) => (v == null ? 'market' : fmt(v, 2)) },
    { key: 'x', label: '', nosort: true, fmt: (v, r) => h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { const p = getPaper(); p[m].orders = p[m].orders.filter((o) => o.id !== r.id); savePaper(p); rerender(); } }, 'Cancel') }], rows: A.orders.map((o) => ({ ...o, x: '' })), maxHeight: 0 }) : read('No open orders.'));
  const rej = (A.rej || []).slice(-5).reverse();
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pT.el, pP.el, pO.el,
    rej.length ? h('div', { class: 's12' }, read(...rej.map((r) => `Order ${r.side} ${r.q} ${r.t} was not filled: ${r.why}.`))) : null,
    h('div', { class: 's12 pt-foot' }, read('Paper money only. Prices are end-of-day closes (adjusted for dividends), so a market order waits for the next close. Switch to practice fills to execute at the last close while learning.'),
      button('Reset this account', () => { if (!window.confirm(`Reset the ${MK[m].name} account to ${money(m, MK[m].cash0)}? All its trades are deleted.`)) return; const p = getPaper(); p[m] = blankAcct(m, D.last); savePaper(p); rerender(); }, 'sm ghost'))));
}

// ------------------------------------------------------------------ History
async function history(root, m, P, D, c) {
  const A = P[m];
  const cv = await curve(m, A, D);
  const b0 = cv.find((x) => x[2] != null);
  const r = cv.slice(1).map((x, i) => x[1] / cv[i][1] - 1);
  const sells = A.fills.filter((f) => f.side === 'sell');
  const wins = sells.filter((f) => f.pnl > 0).length;
  const fees = A.fills.reduce((a, f) => a + f.fee, 0);
  const { mdd } = E.drawdowns(r);
  const sd = r.length > 1 ? Math.sqrt(r.reduce((a, x) => a + x * x, 0) / r.length - (r.reduce((a, x) => a + x, 0) / r.length) ** 2) : 0;
  const V = cv.length ? cv[cv.length - 1][1] : A.cash0;
  const k = kpis([
    { l: 'Return since start', v: spct(V / A.cash0 - 1, 2), d: b0 && cv.length ? `${MK[m].benchName} ${spct(cv[cv.length - 1][2] / b0[2] - 1, 2)}` : '', tone: V >= A.cash0 ? 'pos' : 'neg' },
    { l: 'Worst fall', v: pct(mdd, 1), d: 'peak to trough of the account', tone: 'neg' },
    { l: 'Volatility', v: r.length > 10 ? pct(sd * Math.sqrt(252)) : '–', d: r.length > 10 ? 'a year, from daily values' : 'needs 10+ days' },
    { l: 'Closed trades won', v: sells.length ? `${wins} of ${sells.length}` : '–', d: sells.length ? pct(wins / sells.length, 0) + ' winning' : 'no sells yet' },
    { l: 'Charges paid', v: money(m, fees, 0), d: `${A.fills.length} fills` },
  ]);
  const p1 = panel({ title: 'Account value vs the market', sub: `${MK[m].benchName} scaled to the same start`, span: 12 }), c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Every fill', span: 12, flush: true, actions: A.fills.length ? [button('Download (CSV)', () => downloadCSV(`finzoid-paper-${m}-fills.csv`, A.fills.map((f) => ({ date: f.d, symbol: f.t, side: f.side, qty: f.q, price: f.px, charges: +(+f.fee).toFixed(2), realised_pnl: f.pnl == null ? '' : +(+f.pnl).toFixed(2), fill: f.instant ? 'practice' : 'realistic' }))), 'sm')] : [] });
  p2.body.append(A.fills.length ? table({ columns: [{ key: 'd', label: 'Filled at close of' }, { key: 't', label: 'Symbol' }, { key: 'side', label: 'Side' }, { key: 'q', label: 'Qty', num: true }, { key: 'px', label: 'Price', num: true, fmt: (v) => fmt(v, 2) },
    { key: 'fee', label: 'Charges', num: true, fmt: (v) => money(m, v, 2) }, { key: 'pnl', label: 'Realised P&L', num: true, fmt: (v) => (v == null ? '–' : money(m, v)), cls: (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '') }, { key: 'instant', label: 'Fill', fmt: (v) => (v ? 'practice' : 'realistic') }],
    rows: A.fills.slice().reverse(), maxHeight: 480 }) : read('No fills yet.'));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), p1.el, p2.el, m === 'in' ? taxPanel(A) : h('div', { class: 's12' }, read('Tax for an Indian resident on US shares: gains on shares held more than 24 months are taxed at 12.5%; shorter holdings at your income-tax slab rate. Dividends are taxed at slab after a 25% US withholding, which can usually be claimed as a foreign tax credit.'))));
  if (cv.length < 2 || !A.fills.length) {
    c1.replaceWith(h('div', { class: 'pt-empty' }, h('h4', {}, 'Nothing to chart yet.'), h('p', {}, 'The account value is drawn from the first trading day after your first fill, next to the market from the same start.'),
      h('a', { class: 'btn primary', href: '#/paper/trade' }, 'Place an order')));
  } else {
    const tr = [line(cv.map((x) => x[0]), cv.map((x) => x[1]), 'Your account', c.accent)];
    if (b0) tr.push(line(cv.map((x) => x[0]), cv.map((x) => (x[2] == null ? null : A.cash0 * x[2] / b0[2])), MK[m].benchName, c.c[0], { line: { width: 1.3, dash: 'dot', color: c.c[0] } }));
    draw(c1, tr, { yaxis: { title: { text: MK[m].cur } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 }, ...(cv.length < 2 ? { xaxis: { type: 'category' } } : {}) });
  }
}

// Capital gains tax on Indian listed shares (rules from 23 Jul 2024): held up to 12 months short-term at 20%,
// longer long-term at 12.5% on gains above Rs 1.25 lakh a financial year, plus 4% cess. Losses are netted.
function taxPanel(A) {
  const fy = (d) => { const y = +d.slice(0, 4), mo = +d.slice(5, 7); return mo >= 4 ? `FY ${y}-${String(y + 1).slice(2)}` : `FY ${y - 1}-${String(y).slice(2)}`; };
  const firstBuy = {}, qty = {};
  const per = {};
  for (const f of A.fills) {
    if (f.side === 'buy') { if (!firstBuy[f.t]) firstBuy[f.t] = f.d; qty[f.t] = (qty[f.t] || 0) + f.q; continue; }
    const held = (new Date(f.d) - new Date(firstBuy[f.t] || f.d)) / 864e5;
    const k = fy(f.d); per[k] = per[k] || { st: 0, lt: 0 };
    per[k][held > 365 ? 'lt' : 'st'] += (f.pnl ?? 0) + 0.001 * f.px * f.q; // STT cannot be deducted from capital gains
    qty[f.t] = (qty[f.t] || 0) - f.q;
    if (qty[f.t] <= 1e-9) delete firstBuy[f.t]; // a later buy starts a new holding period
  }
  const rows = Object.entries(per).map(([k, v]) => {
    let st = v.st, lt = v.lt;
    if (st < 0) { lt += st; st = 0; } // a short-term loss can be set off against long-term gains
    const ltTax = Math.max(0, lt - 125000);
    return { k, st: v.st, lt: v.lt, tax: (0.2 * Math.max(st, 0) + 0.125 * ltTax) * 1.04 };
  });
  const p = panel({ title: 'Capital gains tax if these were real trades', sub: 'Indian resident, listed shares, estimate', span: 12, flush: true, actions: rows.length ? [button('Download (CSV)', () => downloadCSV('finzoid-paper-tax-estimate.csv', rows.map((r) => ({ financial_year: r.k, short_term_gain: Math.round(r.st), long_term_gain: Math.round(r.lt), tax_estimate: Math.round(r.tax) }))), 'sm')] : [] });
  p.body.append(rows.length ? table({ columns: [{ key: 'k', label: 'Financial year' }, { key: 'st', label: 'Short-term gain', num: true, fmt: (v) => money('in', v), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'lt', label: 'Long-term gain', num: true, fmt: (v) => money('in', v), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'tax', label: 'Tax with 4% cess', num: true, fmt: (v) => money('in', v) }], rows, maxHeight: 0 }) : read('No sells yet, so no capital gains.'),
    read('Shares held up to 12 months: short-term, taxed at 20%. Longer: long-term, taxed at 12.5% on gains above Rs 1.25 lakh in a financial year. A 4% cess is added. Short-term losses are set off first against long-term gains; STT is not deductible. The holding period counts from your first buy of the stock. This is an estimate for learning, not tax advice.'));
  return p.el;
}

// ------------------------------------------------------------------ Rules
function rules(root) {
  const ex = charges('in', 'buy', 100000, 100), exs = charges('in', 'sell', 100000, 100), us = charges('us', 'sell', 10000, 50);
  const p = panel({ title: 'How paper trading works here', span: 7 });
  p.body.append(read(
    '<b>Money.</b> Each account starts with virtual money: Rs 10 lakh for India and $10,000 for the US. Nothing is real and nothing can be withdrawn.',
    '<b>Prices.</b> End-of-day closing prices, updated every weekday evening for India and overnight for the US. Real-time exchange prices need a paid licence, so FinZoid does not show them.',
    '<b>Realistic fills (default).</b> A market order fills at the first closing price published after you place it. A limit buy fills at the first close at or below your price, a limit sell at or above it, and a stop-loss sells at the first close at or below your stop. Unfilled orders expire after 30 trading days. Because no order can fill at a price that was already known, results cannot be gamed.',
    '<b>Practice fills.</b> Market orders fill at once at the last close. Use this to learn the screens; results are marked as practice.',
    '<b>Where it is saved.</b> In this browser. Sign in under <a href="#/me/settings">Watchlist → Settings and backup</a> to keep your accounts on all your devices.',
    '<b>Trade from code.</b> The FinZoid Python library has the same accounts and rules, so you can run a strategy on a schedule: <code>pip install finzoid</code>, then <code>fz.PaperAccount("in").buy("INFY", 10)</code>. Examples on <a href="#/data/api">Data and API → API and Python</a>. Accounts made in Python are saved on that computer, separate from this browser.',
    '<b>Risk tools.</b> Send your Indian holdings to <a href="#/plab/risk">Portfolio</a> to see VaR, stress tests and beta for them.',
    'Paper trading is for learning. FinZoid gives no tips, takes no money and offers no prizes.'));
  const q = panel({ title: 'Charges included', span: 5, flush: true });
  const rows = [
    ...Object.entries(ex.parts).map(([k, v]) => ({ m: 'India buy Rs 1 lakh', k, v: 'Rs ' + v.toFixed(2) })),
    ...Object.entries(exs.parts).map(([k, v]) => ({ m: 'India sell Rs 1 lakh', k, v: 'Rs ' + v.toFixed(2) })),
    ...Object.entries(us.parts).map(([k, v]) => ({ m: 'US sell $10,000', k, v: '$' + v.toFixed(2) })),
  ];
  q.body.append(table({ columns: [{ key: 'm', label: 'Trade' }, { key: 'k', label: 'Charge' }, { key: 'v', label: 'Amount', num: true }], rows, maxHeight: 0 }),
    read('India: delivery trades with a zero-brokerage broker. STT 0.1% on both sides, stamp duty 0.015% on buys, NSE fee 0.00307%, SEBI fee Rs 10 a crore, 18% GST on the exchange and SEBI fees, and a DP charge of about Rs 15.34 per stock sold. US: zero commission; the SEC fee and FINRA trading activity fee apply to sells (approximate current rates).'));
  root.append(h('div', { class: 'grid' }, p.el, q.el));
}
