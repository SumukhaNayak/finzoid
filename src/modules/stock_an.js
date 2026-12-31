// Stock analysis: one stock, everything a short-term trader checks before a trade of a few days.
// Dividends and ex-dates, delivery and buying or selling pressure, futures positions, news tone, price levels,
// and a planner that says how often a profit target was reached in the past. Readings, not advice.
import { h, panel, kpis, table, read, chartBox, seg, button } from '../lib/ui.js';
import { draw, line, bars, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, spct, rs } from '../lib/format.js';
import { getMe, setMe, toggleWatch, isWatched } from '../lib/store.js';
import * as T from '../lib/ta.js';
import { bars as getBars } from '../lib/bars.js';
import { withLive, liveData, timeLabel, isOpen } from '../lib/live.js';
import { symbols, picker } from './tech.js';
import { charges } from './paper.js';
import { saveBlob } from '../lib/native.js';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dshort = (d) => (d ? `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '–');
const dday = (d) => `${DAY[new Date(d + 'T12:00:00Z').getUTCDay()]} ${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}`;
const n2 = (v, d = 2) => (v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }));
const rupee = (v, d = 2) => (v == null || !isFinite(v) ? '–' : 'Rs ' + n2(v, d));
const inr0 = (v) => (v == null || !isFinite(v) ? '–' : (v < 0 ? '−' : '') + 'Rs ' + Math.abs(Math.round(v)).toLocaleString('en-IN'));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const median = (a) => { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const todayIST = () => new Date(Date.now() + 19800e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

const DEF = { cap: 100000, profit: 2000, days: 4, stop: null };
const getS = () => ({ ...DEF, ...(getMe().an || {}) });
const setS = (p) => setMe({ an: { ...getS(), ...p } });

// ------------------------------------------------------------------ dividends from the price file
// Yahoo's adjusted close is the close with later dividends taken out. On an ex-date the ratio of adjusted to
// plain close steps up, and the size of the step gives the dividend: D = previous close × (1 − f(before) / f(on)).
// Amounts are per share as the stock trades today (after any later split or bonus).
export function dividendsFrom(raw, cal) {
  const out = [];
  if (!raw || !raw.a) return out;
  for (let i = 1; i < raw.c.length; i++) {
    const c0 = raw.c[i - 1], c1 = raw.c[i], a0 = raw.a[i - 1], a1 = raw.a[i];
    if (!c0 || !c1 || !a0 || !a1) continue;
    const ratio = (a0 / c0) / (a1 / c1), D = c0 * (1 - ratio);
    if (ratio > 0.5 && D >= 0.1 && D / c0 > 0.0008) {
      const amt = Math.round(D * 20) / 20; // dividends are declared in steps of 5 paise or more
      out.push({ i, d: cal[raw.s + i], amt, prev: c0, open: raw.o ? raw.o[i] : null, close: c1, low: raw.l ? raw.l[i] : null });
    }
  }
  return out;
}

// ------------------------------------------------------------------ the short-trade test
// Buy at a day's close; over the next N days, a day whose low reaches the stop counts as a stop (even if the
// target was also reached that day, since the order within a day is unknown); otherwise a high at the target counts
// as a win; otherwise sell at the close of day N.
function tradeTest(B, from, N, up, dn, filter) {
  const res = { n: 0, win: 0, stop: 0, none: 0, noneRet: [], days: [] };
  for (let s = Math.max(1, from); s + N < B.c.length; s++) {
    if (filter && !filter(s)) continue;
    const e = B.c[s], tg = e * (1 + up), st = e * (1 - dn);
    let out = null;
    for (let k = 1; k <= N; k++) {
      if (B.l[s + k] <= st) { out = 'stop'; break; }
      if (B.h[s + k] >= tg) { out = 'win'; res.days.push(k); break; }
    }
    res.n++;
    if (out === 'win') res.win++;
    else if (out === 'stop') res.stop++;
    else { res.none++; res.noneRet.push(B.c[s + N] / e - 1); }
  }
  return res;
}

// Where to look: the NIFTY 500 stocks where buyers or sellers stepped in on the last session (price move with
// volume and delivery well above their own 20-day averages), and the ex-dividend dates coming up.
function ideas(deliv, fund, uni, today, deals) {
  if (!deliv || !deliv.last) return null;
  const name = new Map(uni.series.map((u) => [u.t, u.n]));
  const k = deliv.dates.length - 1;
  const rows = Object.entries(deliv.last).map(([t, [ch, vr, px]]) => {
    const d = deliv.rows[t] || [], dl = d[k], prev = d.slice(Math.max(0, k - 20), k).filter((x) => x != null);
    const avg = prev.length >= 10 ? prev.reduce((a, x) => a + x, 0) / prev.length : null;
    return { t, n: name.get(t) || t, ch, vr, px, dl, dr: dl != null && avg ? dl / avg : null };
  }).filter((r) => r.vr != null && r.dr != null && r.vr >= 1.3 && r.dr >= 1.15 && Math.abs(r.ch) >= 0.01);
  const score = (r) => Math.log(r.vr) + Math.log(r.dr) + 10 * Math.abs(r.ch);
  const buy = rows.filter((r) => r.ch > 0).sort((a, b) => score(b) - score(a)).slice(0, 6);
  const sell = rows.filter((r) => r.ch < 0).sort((a, b) => score(b) - score(a)).slice(0, 6);
  const ex = fund && fund.rows ? Object.entries(fund.rows).filter(([, f]) => f.div_d && f.div_d >= today).map(([t, f]) => ({ t, n: name.get(t) || t, d: f.div_d, amt: f.div })).sort((a, b) => (a.d > b.d ? 1 : -1)).slice(0, 8) : [];
  const open1 = (r) => { location.hash = '#/stock/analyse?s=' + encodeURIComponent(r.t); };
  const cols = [{ key: 't', label: 'Stock' }, { key: 'ch', label: 'Move', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'vr', label: 'Volume', num: true, fmt: (v) => v.toFixed(1) + '×' }, { key: 'dl', label: 'Delivery', num: true, fmt: (v, r) => `${v.toFixed(0)}% (${r.dr.toFixed(1)}×)` }];
  const p = panel({ title: 'Where to look', sub: `NIFTY 500, session of ${dshort(deliv.dates[k])} · click a row to analyse it`, span: 12, cls: 'an-ideas' });
  const box = (t, el) => h('div', {}, h('h4', {}, t), el);
  p.body.append(h('div', { class: 'an-ideas-g' },
    box('Buyers stepped in', buy.length ? table({ columns: cols, rows: buy, maxHeight: 0, onRowClick: open1 }) : read('No stock rose 1% or more on high volume and high delivery.')),
    box('Sellers stepped in', sell.length ? table({ columns: cols, rows: sell, maxHeight: 0, onRowClick: open1 }) : read('No stock fell 1% or more on high volume and high delivery.')),
    box(deals && deals.days && deals.days.length ? `Bulk and block deals · ${dshort(deals.days[deals.days.length - 1])}` : 'Bulk and block deals', (() => {
      if (!deals || !deals.rows) return read('No deal data yet.');
      const last = deals.days[deals.days.length - 1];
      // one line per client and stock; a client who bought and sold the same day was trading, not investing
      const agg = new Map();
      deals.rows.filter((r) => r[0] === last).forEach((r) => { const k = r[2] + '|' + r[3]; const g = agg.get(k) || { t: r[2], who: r[3], b: 0, s: 0 }; g[r[4] === 'B' ? 'b' : 's'] += r[5] * r[6]; agg.set(k, g); });
      const dr = [...agg.values()].map((g) => ({ ...g, side: g.b && g.s ? 'BS' : g.b ? 'B' : 'S', val: Math.max(g.b, g.s) })).sort((a, b) => (a.side === 'BS') - (b.side === 'BS') || b.val - a.val).slice(0, 6);
      return dr.length ? table({ columns: [{ key: 't', label: 'Stock' }, { key: 'side', label: '', fmt: (v) => (v === 'B' ? 'Bought' : v === 'S' ? 'Sold' : 'Both sides'), cls: (v) => (v === 'B' ? 'pos' : v === 'S' ? 'neg' : '') }, { key: 'who', label: 'By', fmt: (v) => { const m = window.innerWidth < 620 ? 16 : 26; return v.length > m ? v.slice(0, m - 1) + '…' : v; } }, { key: 'val', label: 'Value', num: true, fmt: (v) => 'Rs ' + (v / 1e7).toFixed(1) + ' cr' }], rows: dr, maxHeight: 0, onRowClick: open1 })
        : read('No bulk or block deals in NIFTY 500 stocks on the last session.');
    })()),
    box('Ex-dividend soon', ex.length ? table({ columns: [{ key: 't', label: 'Stock' }, { key: 'd', label: 'Ex-date', fmt: (v) => dday(v) }, { key: 'amt', label: 'Dividend', num: true, fmt: (v) => (v ? rupee(v) : '–') }], rows: ex, maxHeight: 0, onRowClick: open1 })
      : read('No ex-dividend dates announced for the coming days in the company data.'))),
  h('p', { class: 'faint an-note' }, 'A stock is listed when it moved at least 1% with volume at least 1.3 times and delivery at least 1.15 times its own 20-day averages, ranked by how far all three stood out. These are readings, not tips.'));
  return p.el;
}

export async function analyse(root, c, params = {}) {
  const all = await symbols();
  const syms = all.filter((s) => !s.id.startsWith('US:'));
  const want = params.s ? decodeURIComponent(params.s).toUpperCase() : (getMe().desk || {}).s;
  const s1 = syms.find((x) => x.id === want) || syms.find((x) => x.id === 'RELIANCE');
  const id = s1.id;
  if (want && want.startsWith('US:')) root.append(read('This analysis covers Indian stocks and ETFs; US stocks are on the Quote page. Showing ' + id + '.'));

  const [B0, N0, raw, cal, fund, deliv, news, iv, fut, uni, scores, deals] = await Promise.all([
    getBars(id), getBars('NIFTY50').catch(() => null), load('portal/px/' + id).catch(() => null), load('portal/cal'),
    load('insights/fund').catch(() => null), load('insights/deliv').catch(() => null), load('news').catch(() => null),
    load('insights/iv_latest').catch(() => null), load('portal/fo/fut/' + id).catch(() => null), load('portal/universe'),
    load('insights/algo/scores').catch(() => null), load('insights/deals').catch(() => null)]);
  const liqP = load('insights/liquidity').catch(() => null);
  const B = withLive(B0, id), N = N0 ? withLive(N0, 'NIFTY50') : null;
  const n = B.c.length - 1, px = B.c[n], prevC = B.c[n - 1], d1 = px / prevC - 1;
  const u = uni.series.find((x) => x.t === id) || {};
  const isIdx = u.g === 'Index' || /index/i.test(u.s || '');
  const f = fund && fund.rows ? fund.rows[id] : null;
  const S = getS();
  const today = todayIST();
  const Q = liveData(), lq = Q && Q.in && Q.in.rows ? Q.in.rows[id] : null;
  const liveToday = !!(B.live && lq && Q.in.date === B.D[n]);
  const stand = []; // what stands out: { t: 'pos' | 'neg' | 'mid', h, p }

  // ---------------------------------------------------------------- header
  const wb = button(isWatched(id) ? '★ On watchlist' : '☆ Add to watchlist', () => { toggleWatch(id); wb.textContent = isWatched(id) ? '★ On watchlist' : '☆ Add to watchlist'; }, 'sm');
  const ctl = h('div', { class: 'plab-goal tech-ctl' }, picker(syms, id, (x) => { setMe({ desk: { ...(getMe().desk || {}), s: x } }); location.hash = '#/stock/analyse?s=' + encodeURIComponent(x); }));
  const head = h('div', { class: 'sd-head' },
    h('div', { class: 'sd-id' }, h('div', { class: 'sd-name' }, s1.name), h('div', { class: 'sd-sub' }, [id, u.s, f && f.ind].filter(Boolean).join(' · '))),
    h('div', { class: 'sd-px' }, h('div', { class: 'sd-big' }, (isIdx ? '' : 'Rs ') + n2(px)),
      h('div', { class: d1 >= 0 ? 'pos' : 'neg' }, `${spct(d1, 2)} · ${B.live ? (B.live.open ? 'delayed, ' : 'close, ') + B.live.label : 'close of ' + dshort(B.D[n])}`)),
    h('div', { class: 'sd-act' }, wb, h('a', { class: 'btn sm', href: `#/stock/quote?s=${encodeURIComponent(id)}` }, 'Quote page'),
      h('a', { class: 'btn sm', href: `#/tech/chart?s=${encodeURIComponent(id)}` }, 'Chart'),
      isIdx ? null : h('a', { class: 'btn sm primary', href: `#/paper/trade?m=in&s=${encodeURIComponent(id)}` }, 'Practise this trade')));

  // ---------------------------------------------------------------- technical readings
  const sma20 = T.sma(B.c, 20), sma50 = T.sma(B.c, 50), sma200 = T.sma(B.c, 200);
  const rsi = T.rsi(B.c, 14), atr = T.atr(B.h, B.l, B.c, 14);
  const atrP = atr[n] / px;
  const above = (s) => (s[n] != null ? px > s[n] : null);
  const trendN = [above(sma20), above(sma50), above(sma200)].filter((x) => x === true).length;
  if (sma200[n] != null) stand.push(trendN === 3 ? { t: 'pos', h: 'Uptrend', p: 'Price is above its 20, 50 and 200-day averages.' }
    : trendN === 0 ? { t: 'neg', h: 'Downtrend', p: 'Price is below its 20, 50 and 200-day averages.' }
      : { t: 'mid', h: 'Mixed trend', p: `Price is above ${trendN} of its 20, 50 and 200-day averages (${['20', '50', '200'].filter((_, k) => [above(sma20), above(sma50), above(sma200)][k]).join(', ') || 'none'}-day).` });
  const r = rsi[n];
  if (r != null) stand.push(r >= 70 ? { t: 'mid', h: `RSI ${r.toFixed(0)}: stretched up`, p: 'Strong recent buying; stocks this stretched often pause or pull back for a few days.' }
    : r <= 30 ? { t: 'mid', h: `RSI ${r.toFixed(0)}: stretched down`, p: 'Heavy recent selling; bounces are common from here, but so are further falls in a downtrend.' }
      : { t: 'mid', h: `RSI ${r.toFixed(0)}`, p: r >= 50 ? 'Buyers have had the upper hand over the last 14 days, without being stretched.' : 'Sellers have had the upper hand over the last 14 days, without being stretched.' });
  // volume today against its 20-day average (today's is only partial while the market is open)
  let volNote = null;
  if (B.v) {
    const avgV = mean(B.v.slice(-21, -1).filter((x) => x > 0));
    const vr = B.v[n] && avgV ? B.v[n] / avgV : null;
    if (vr != null) volNote = { vr, partial: !!(B.live && B.live.open) };
    if (vr != null && !(B.live && B.live.open) && vr >= 1.8) stand.push({ t: d1 >= 0 ? 'pos' : 'neg', h: `Volume ${vr.toFixed(1)}× normal`, p: `The last session traded ${vr.toFixed(1)} times its 20-day average volume while the price ${d1 >= 0 ? 'rose' : 'fell'}: a sign of strong ${d1 >= 0 ? 'buying' : 'selling'}.` });
  }

  // ---------------------------------------------------------------- dividends
  const divs = isIdx ? [] : dividendsFrom(raw, cal);
  const Nmap = N ? new Map(N.D.map((d, i) => [d, i])) : new Map();
  const rawD = raw ? raw.c.map((_, i) => cal[raw.s + i]) : [];
  const divRows = divs.map((x) => {
    let rec = null;
    for (let k = x.i; k < raw.c.length && k <= x.i + 120; k++) if (raw.c[k] >= x.prev) { rec = k - x.i; break; }
    const ni = Nmap.get(x.d), nifty = ni ? N.c[ni] / N.c[ni - 1] - 1 : null;
    const move = x.close / x.prev - 1;
    return { d: x.d, amt: x.amt, y: x.amt / x.prev, gap: x.open ? x.open / x.prev - 1 : null, move, nifty, ex: nifty != null ? move - nifty : null,
      ratio: (x.prev - x.close) / x.amt, rec, recOpen: x.i + 120 >= raw.c.length && rec == null };
  }).reverse();
  const yearAgo = new Date(Date.parse(B.D[n] + 'T00:00:00Z') - 365 * 864e5).toISOString().slice(0, 10);
  const last12 = divRows.filter((x) => x.d > yearAgo);
  const ttm = last12.reduce((a, x) => a + x.amt, 0);
  // the next ex-date, when Yahoo has one that is still ahead
  const nextEx = f && f.div_d && f.div_d >= today ? { d: f.div_d, amt: f.div || null } : null;
  const months = {};
  divs.slice(-12).forEach((x) => { const m = +x.d.slice(5, 7) - 1; months[m] = (months[m] || 0) + 1; });
  const usual = Object.entries(months).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m]) => MON[m]);
  if (nextEx) {
    const dd = daysBetween(today, nextEx.d);
    stand.push({ t: 'mid', h: `Ex-dividend ${dd === 0 ? 'today' : dd === 1 ? 'tomorrow' : 'in ' + dd + ' days'}`, p: `Goes ex-dividend on ${dday(nextEx.d)}${nextEx.amt ? `, Rs ${n2(nextEx.amt)} a share` : ''}. Buy before that date to get it; on the date the price usually opens lower by about the dividend.` });
  }

  // dividend capture: buy at the close 3 trading days before the ex-date, sell at the close 3 days after, with the dividend
  const cap = divs.filter((x) => x.i - 3 >= 0 && x.i + 2 < raw.c.length).map((x) => {
    const buy = raw.c[x.i - 3], sell = raw.c[x.i + 2];
    return (sell + x.amt) / buy - 1 - 0.0025; // about 0.25% for charges both ways
  });

  // ---------------------------------------------------------------- delivery and buying or selling pressure
  const dv = deliv && deliv.rows ? deliv.rows[id] : null;
  let delivInfo = null;
  if (dv) {
    const ds = deliv.dates, pxm = new Map(B0.D.map((d, i) => [d, i]));
    const pts = ds.map((d, k) => { const i = pxm.get(d); return { d, p: dv[k], ch: i ? B0.c[i] / B0.c[i - 1] - 1 : null }; }).filter((x) => x.p != null);
    const last = pts[pts.length - 1], avg20 = mean(pts.slice(-21, -1).map((x) => x.p));
    const r20 = pts.slice(-20);
    const upD = mean(r20.filter((x) => x.ch > 0).map((x) => x.p)), dnD = mean(r20.filter((x) => x.ch < 0).map((x) => x.p));
    delivInfo = { pts, last, avg20, upD, dnD };
    if (last && avg20) {
      const hi = last.p >= avg20 * 1.25, lo = last.p <= avg20 * 0.75;
      if (hi) stand.push({ t: last.ch >= 0 ? 'pos' : 'neg', h: `Delivery ${last.p.toFixed(0)}%, above usual`, p: `On ${dday(last.d)} ${last.p.toFixed(0)}% of traded shares went into demat accounts against a 20-day average of ${avg20.toFixed(0)}%, while the price ${last.ch >= 0 ? 'rose' : 'fell'}. High delivery on ${last.ch >= 0 ? 'a rise points to real buying' : 'a fall points to real selling'}, not same-day trading.` });
      else if (lo) stand.push({ t: 'mid', h: `Delivery ${last.p.toFixed(0)}%, below usual`, p: `Mostly same-day trading on ${dday(last.d)} (20-day average ${avg20.toFixed(0)}%), so the day's move says less about real buying or selling.` });
    }
  }
  // the last 20 sessions: volume on up days against volume on down days, and where closes sat in the day's range
  let press = null;
  if (B0.v) {
    let upV = 0, dnV = 0; const clv = [];
    for (let i = B0.c.length - 20; i < B0.c.length; i++) {
      if (i < 1) continue;
      const ch = B0.c[i] - B0.c[i - 1];
      if (ch > 0) upV += B0.v[i] || 0; else if (ch < 0) dnV += B0.v[i] || 0;
      const rg = B0.h[i] - B0.l[i];
      if (rg > 0) clv.push(((B0.c[i] - B0.l[i]) - (B0.h[i] - B0.c[i])) / rg);
    }
    press = { ratio: dnV ? upV / dnV : null, clv: mean(clv) };
  }
  // today, from the 5-minute bars: volume on rising bars against falling bars, and the day's average traded price
  let intra = null;
  if (liveToday && lq.vb && lq.c && lq.c.length > 2) {
    let up = 0, dn = 0, pv = 0, vv = 0;
    for (let k = 0; k < lq.c.length; k++) {
      const vol = lq.vb[k] || 0, prev = k ? lq.c[k - 1] : lq.prev;
      if (lq.c[k] > prev) up += vol; else if (lq.c[k] < prev) dn += vol;
      pv += lq.c[k] * vol; vv += vol;
    }
    intra = { buyShare: up + dn ? up / (up + dn) : null, vwap: vv ? pv / vv : null, bars: lq.c.length };
    if (intra.buyShare != null && intra.vwap) stand.push({ t: intra.buyShare >= 0.55 && px > intra.vwap ? 'pos' : intra.buyShare <= 0.45 && px < intra.vwap ? 'neg' : 'mid', h: `Today: ${Math.round(100 * intra.buyShare)}% of volume on rising bars`, p: `Price ${px > intra.vwap ? 'above' : 'below'} today's average traded price (Rs ${n2(intra.vwap)}), so ${px > intra.vwap ? 'most of today\'s buyers are in profit' : 'most of today\'s buyers are at a loss'}.` });
  }

  // ---------------------------------------------------------------- futures positions (F&O stocks)
  let fo = null;
  if (fut && fut.length > 3) {
    const rows = fut.slice(-11).map((x) => ({ d: x[0], spot: x[1], f: x[3], oi: (x[5] || 0) + (x[10] || 0) + (x[15] || 0), exp: x[2], lot: x[17] }));
    const out = rows.slice(1).map((x, k) => {
      const p0 = rows[k], dp = x.f / p0.f - 1, doi = p0.oi ? x.oi / p0.oi - 1 : 0;
      const lab = Math.abs(doi) < 0.005 ? 'Little change' : dp >= 0 && doi > 0 ? 'Long build-up' : dp < 0 && doi > 0 ? 'Short build-up' : dp >= 0 ? 'Short covering' : 'Long unwinding';
      return { ...x, dp, doi, lab };
    }).reverse();
    const l = out[0], basis = l.spot ? l.f / l.spot - 1 : null, dte = Math.max(1, daysBetween(l.d, l.exp));
    const oi5 = rows.length > 5 ? rows[rows.length - 1].oi / rows[rows.length - 6].oi - 1 : null, p5 = rows.length > 5 ? rows[rows.length - 1].f / rows[rows.length - 6].f - 1 : null;
    fo = { out, l, basis, ann: basis != null ? basis * 365 / dte : null, oi5, p5, ivr: iv && iv.rows ? iv.rows[id] : null };
    stand.push({ t: l.lab === 'Long build-up' || l.lab === 'Short covering' ? 'pos' : l.lab === 'Short build-up' || l.lab === 'Long unwinding' ? 'neg' : 'mid', h: `Futures: ${l.lab.toLowerCase()}`, p: `On ${dday(l.d)} the futures price ${l.dp >= 0 ? 'rose' : 'fell'} ${pct(Math.abs(l.dp), 1)} and open positions ${l.doi >= 0 ? 'rose' : 'fell'} ${pct(Math.abs(l.doi), 1)}. ${({ 'Long build-up': 'New buyers are adding positions.', 'Short build-up': 'New sellers are adding positions.', 'Short covering': 'Sellers are closing positions, which pushes the price up.', 'Long unwinding': 'Buyers are closing positions.', 'Little change': 'Traders did not add or close much.' })[l.lab]}` });
  }

  // ---------------------------------------------------------------- news
  const cut30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), cut7 = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  // headlines tagged with the company (NIFTY 100); for other stocks, headlines that name the company
  const nameKey = (() => {
    const generic = /^(ltd|limited|india|industries|industry|company|co|corporation|corp|the|and|of|enterprises)$/i;
    const w = String(s1.name || '').replace(/\(.*?\)/g, ' ').replace(/[^A-Za-z0-9& ]+/g, ' ').split(/\s+/).filter(Boolean);
    while (w.length && /^the$/i.test(w[0])) w.shift();
    if (w.length >= 2 && !generic.test(w[1])) return w.slice(0, 2).join(' ');
    return w[0] && w[0].length >= 5 && !generic.test(w[0]) ? w[0] : null;
  })();
  const nameRe = nameKey ? new RegExp('\\b' + nameKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + '\\b', 'i') : null;
  const tagged = u.g === 'NIFTY 100';
  const items = (news && news.items ? news.items : []).filter((x) => String(x.time).slice(0, 10) >= cut30 && ((x.cos || []).includes(id) || (!tagged && !isIdx && nameRe && nameRe.test(x.title))))
    .sort((a, b) => (b.time > a.time ? 1 : -1));
  const wk = items.filter((x) => String(x.time).slice(0, 10) >= cut7);
  const tone7 = wk.length ? mean(wk.map((x) => +x.s || 0)) : null;
  if (wk.length) stand.push({ t: tone7 > 0.15 ? 'pos' : tone7 < -0.15 ? 'neg' : 'mid', h: `News: ${wk.length} headline${wk.length > 1 ? 's' : ''} this week, ${tone7 > 0.15 ? 'positive' : tone7 < -0.15 ? 'negative' : 'mixed'}`, p: `Average tone ${tone7 > 0 ? '+' : ''}${tone7.toFixed(2)} on a scale from −1 to +1 (FinBERT, a finance language model). Latest: “${wk[0].title}”` });

  // ---------------------------------------------------------------- results date
  if (f && f.res && f.res >= today) {
    const dd = daysBetween(today, f.res);
    if (dd <= 21) stand.push({ t: 'mid', h: `Results ${f.res_est ? 'expected ' : ''}${dd <= 1 ? (dd ? 'tomorrow' : 'today') : 'in ' + dd + ' days'}`, p: `Quarterly results ${f.res_est ? 'are estimated for' : 'are on'} ${dday(f.res)}. Prices move more than usual around results, in either direction, so a short trade across that date carries more risk.` });
  }

  // ---------------------------------------------------------------- model rank (published 5 trading days late)
  const sc = scores && scores.rows ? scores.rows[id] : null;
  if (sc) stand.push({ t: sc[1] >= 0.8 ? 'pos' : sc[1] <= 0.2 ? 'neg' : 'mid', h: `Algo model: ${sc[1] >= 0.8 ? 'top' : sc[1] <= 0.2 ? 'bottom' : 'middle'} of NIFTY 100`, p: `FinZoid's machine-learning model ranked it ${Math.round(sc[1] * 100)} out of 100 on ${dshort(scores.asof)} (shown ${scores.delay} trading days late). Its record is weak: the top fifth beat the bottom fifth by a small, not significant margin.` });

  // ---------------------------------------------------------------- bulk and block deals (the panel is drawn further down)
  const myDeals = deals && deals.rows ? deals.rows.filter((r) => r[2] === id).map((r) => ({ d: r[0], kind: r[1], who: r[3], side: r[4], qty: r[5], px: r[6], val: r[5] * r[6] })).reverse() : [];
  const recentDeals = myDeals.filter((x) => daysBetween(x.d, today) <= 30);
  if (recentDeals.length) { const x = recentDeals[0]; stand.push({ t: 'mid', h: `${recentDeals.length} bulk or block deal${recentDeals.length > 1 ? 's' : ''} in 30 days`, p: `Latest: ${x.who} ${x.side === 'B' ? 'bought' : 'sold'} ${x.qty.toLocaleString('en-IN')} shares at Rs ${n2(x.px)} on ${dday(x.d)} (about Rs ${(x.val / 1e7).toFixed(1)} crore).` }); }

  // ---------------------------------------------------------------- planner
  const lastDays = Math.max(250, Math.min(B0.c.length - 30, 500));
  const from = B0.c.length - lastDays;
  const atr0 = T.atr(B0.h, B0.l, B0.c, 14);
  const stopDef = Math.max(0.01, Math.min(0.12, 1.5 * (atr0[atr0.length - 1] / B0.c[B0.c.length - 1])));
  const iCap = h('input', { type: 'number', min: 1000, step: 1000, value: S.cap, 'aria-label': 'Amount to invest' });
  const iProf = h('input', { type: 'number', min: 100, step: 100, value: S.profit, 'aria-label': 'Profit target' });
  const iStop = h('input', { type: 'number', min: 0.5, max: 20, step: 0.1, value: (100 * (S.stop || stopDef)).toFixed(1), 'aria-label': 'Stop-loss percent' });
  let days = S.days;
  const sDays = seg({ options: [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [7, '7'], [10, '10']], value: days, onChange: (v) => { days = +v; plan(); } });
  const out = h('div', { class: 'an-plan-out' });
  const cHist = chartBox('an-hist');
  const fld = (l, el, hint) => h('label', { class: 'an-f' }, h('span', {}, l), el, hint ? h('small', {}, hint) : null);
  const sma20b = T.sma(B0.c, 20), rsib = T.rsi(B0.c, 14);
  const bucket = (x) => (x == null ? null : x < 40 ? 0 : x > 60 ? 2 : 1);
  const nowUp = sma20[n] != null ? px > sma20[n] : null, nowB = bucket(rsi[n]);
  const like = (s) => sma20b[s] != null && (B0.c[s] > sma20b[s]) === nowUp && bucket(rsib[s]) === nowB;
  let planResult = null;
  const alertMsg = h('span', { class: 'sub' });
  function plan() {
    const capital = Math.max(0, +iCap.value || 0), profit = Math.max(0, +iProf.value || 0), stop = Math.max(0.001, (+iStop.value || 0) / 100);
    setS({ cap: capital, profit, days, stop: Math.abs(stop - stopDef) < 0.0005 ? null : stop });
    out.innerHTML = '';
    const q = Math.floor(capital / px);
    if (q < 1) { out.append(read(`Rs ${n2(capital, 0)} does not buy one share at ${rupee(px)}.`)); return; }
    const val = q * px, cb = charges('in', 'buy', val, q).total;
    let tp = (val + cb + profit) / q;
    for (let k = 0; k < 3; k++) tp = (val + cb + charges('in', 'sell', q * tp, q).total + profit) / q;
    const up = tp / px - 1, sp = px * (1 - stop), lossAtStop = val - q * sp + cb + charges('in', 'sell', q * sp, q).total;
    const A = tradeTest(B0, from, days, up, stop), L = nowUp != null && nowB != null ? tradeTest(B0, from, days, up, stop, like) : null;
    const ev = (R) => {
      if (!R || !R.n) return null;
      const noneRs = R.noneRet.map((rr) => q * px * rr - cb - charges('in', 'sell', q * px * (1 + rr), q).total);
      return (R.win * profit - R.stop * lossAtStop + noneRs.reduce((a, x) => a + x, 0)) / R.n;
    };
    const evA = ev(A), evL = ev(L);
    planResult = { up, A };
    out.append(
      kpis([
        { l: 'Shares', v: q.toLocaleString('en-IN'), d: `${rupee(val, 0)} at ${rupee(px)}` },
        { l: 'Charges, buy and sell', v: inr0(cb + charges('in', 'sell', q * tp, q).total), d: 'STT, stamp duty, exchange fees, GST (no brokerage)' },
        { l: `Sell price for Rs ${profit.toLocaleString('en-IN')} profit`, v: rupee(tp), d: `a rise of ${spct(up, 2)} after charges`, tone: 'pos' },
        { l: 'Stop-loss price', v: rupee(sp), d: `${pct(stop, 1)} below · loss about ${inr0(lossAtStop)}`, tone: 'neg' },
        { l: `Needed move against a typical day`, v: (up / atrP).toFixed(1) + '×', d: `a typical day's range is ${pct(atrP, 1)} (ATR 14)` },
      ]),
      h('div', { class: 'an-alert' }, button(`Alert me at ${rupee(tp)} or ${rupee(sp)}`, async () => {
        const { latestDate } = await import('../lib/alerts.js');
        const created = await latestDate('in'), now = Date.now().toString(36);
        const add = [{ id: now + 'u', t: id, m: 'in', kind: 'above', v: +tp.toFixed(2), created, hit: null }, { id: now + 'd', t: id, m: 'in', kind: 'below', v: +sp.toFixed(2), created, hit: null }];
        setMe({ alerts: (getMe().alerts || []).concat(add).slice(-100) });
        alertMsg.textContent = 'Two alerts set. They are checked whenever FinZoid is open and new prices arrive; manage them on Watchlist → Price alerts.';
      }, 'sm'), alertMsg),
      h('div', { class: 'an-odds' },
        h('div', { class: 'an-odd' }, h('span', { class: 'l' }, `Past ${A.n} starts (last ${Math.round(lastDays / 250)} years)`),
          h('div', { class: 'an-bar' }, h('i', { class: 'w', style: { width: `${(100 * A.win) / A.n}%` } }), h('i', { class: 's', style: { width: `${(100 * A.stop) / A.n}%` } }), h('i', { class: 'o', style: { width: `${(100 * A.none) / A.n}%` } })),
          h('div', { class: 'an-leg' }, h('span', { class: 'pos' }, `target hit ${pct(A.win / A.n, 0)}`), h('span', { class: 'neg' }, `stop hit ${pct(A.stop / A.n, 0)}`), h('span', {}, `neither ${pct(A.none / A.n, 0)}`)),
          h('div', { class: 'an-ev' }, 'Average result per trade: ', h('b', { class: evA >= 0 ? 'pos' : 'neg' }, inr0(evA)), A.days.length ? ` · when the target was hit, it took ${median(A.days)} day${median(A.days) === 1 ? '' : 's'} (median)` : '')),
        L && L.n >= 20 ? h('div', { class: 'an-odd' }, h('span', { class: 'l' }, `Only days like today (${L.n}): ${nowUp ? 'above' : 'below'} the 20-day average, RSI ${['under 40', '40 to 60', 'over 60'][nowB]}`),
          h('div', { class: 'an-bar' }, h('i', { class: 'w', style: { width: `${(100 * L.win) / L.n}%` } }), h('i', { class: 's', style: { width: `${(100 * L.stop) / L.n}%` } }), h('i', { class: 'o', style: { width: `${(100 * L.none) / L.n}%` } })),
          h('div', { class: 'an-leg' }, h('span', { class: 'pos' }, `target hit ${pct(L.win / L.n, 0)}`), h('span', { class: 'neg' }, `stop hit ${pct(L.stop / L.n, 0)}`), h('span', {}, `neither ${pct(L.none / L.n, 0)}`)),
          h('div', { class: 'an-ev' }, 'Average result per trade: ', h('b', { class: evL >= 0 ? 'pos' : 'neg' }, inr0(evL)))) : null),
      (() => {
        // the same target and stop for each holding period
        const per = [2, 3, 4, 5, 7, 10].map((N) => { const R = tradeTest(B0, from, N, up, stop); return { N, win: R.win / R.n, stop: R.stop / R.n, none: R.none / R.n, ev: ev(R), on: N === days }; });
        return h('div', { class: 'an-per' }, h('h4', {}, `The same Rs ${profit.toLocaleString('en-IN')} target and ${pct(stop, 1)} stop, held for longer or shorter`),
          table({ columns: [{ key: 'N', label: 'Hold up to', fmt: (v) => v + ' days' }, { key: 'win', label: 'Target hit', num: true, fmt: (v) => pct(v, 0), cls: () => 'pos' }, { key: 'stop', label: 'Stop hit', num: true, fmt: (v) => pct(v, 0), cls: () => 'neg' },
            { key: 'none', label: 'Neither', num: true, fmt: (v) => pct(v, 0) }, { key: 'ev', label: 'Average result', num: true, fmt: (v) => inr0(v), cls: (v) => (v >= 0 ? 'pos' : 'neg') }], rows: per, maxHeight: 0, rowClass: (r) => (r.on ? 'an-near' : '') }));
      })(),
      read(`Each start buys at a day's close and watches the next ${days} days: a day whose low reaches the stop counts as a loss even if the high also reached the target that day, since the order within a day is unknown. Trades still open after ${days} days are sold at that close. Past moves say how hard a target is; they do not say what happens next.`));
    // how far the stock moved over N days, with the needed move marked
    const rets = [];
    for (let s = Math.max(1, from); s + days < B0.c.length; s++) rets.push(B0.c[s + days] / B0.c[s] - 1);
    const lo = Math.max(-0.25, Math.min(...rets)), hi = Math.min(0.25, Math.max(...rets)), w = 0.005;
    const edges = []; for (let x = Math.floor(lo / w) * w; x <= hi + 1e-9; x += w) edges.push(x);
    const cnt = edges.map(() => 0); rets.forEach((x) => { const k = Math.min(edges.length - 1, Math.max(0, Math.floor((x - edges[0]) / w))); cnt[k]++; });
    const mid = edges.map((e) => (e + w / 2) * 100);
    draw(cHist, [bars(mid, cnt.map((x) => (100 * x) / rets.length), `${days}-day change`, mid.map((m) => (m / 100 >= up ? c.pos : m < 0 ? withAlpha(c.neg, 0.55) : withAlpha(c.muted || '#8b95a5', 0.45))),
      { hovertemplate: '%{x:.1f}%: %{y:.1f}% of starts<extra></extra>' })],
    { xaxis: { title: { text: `Change over ${days} trading days (%)` }, ticksuffix: '%' }, yaxis: { title: { text: 'Share of starts (%)' } }, bargap: 0.05, showlegend: false,
      shapes: [{ type: 'line', x0: up * 100, x1: up * 100, yref: 'paper', y0: 0, y1: 1, line: { color: c.pos, width: 2, dash: 'dot' } }],
      annotations: [{ x: up * 100, yref: 'paper', y: 1, text: `needed ${spct(up, 1)}`, showarrow: false, xanchor: 'left', font: { color: c.pos, size: 11 } }] });
  }
  [iCap, iProf, iStop].forEach((x) => x.addEventListener('change', plan));
  const pPlan = panel({ title: 'Short-trade planner', sub: 'How often a profit target was reached in the past', span: 12 });
  if (isIdx) pPlan.body.append(read(`An index cannot be bought directly. The figures below treat ${s1.name} like a share price; to trade it, use an index ETF such as <a href="#/stock/analyse?s=NIFTYBEES">NIFTYBEES</a> or index futures.`));
  pPlan.body.append(h('div', { class: 'an-plan-in' },
    fld('Amount to invest (Rs)', iCap), fld('Profit target (Rs)', iProf, 'after all charges'),
    h('div', { class: 'an-f' }, h('span', {}, 'Hold for at most (trading days)'), sDays), fld('Stop-loss (%)', iStop, `suggested ${pct(stopDef, 1)}: 1.5 typical days`)), out, cHist);

  // ---------------------------------------------------------------- your position and the report
  const pPos = panel({ title: 'Your position and report', sub: 'Breakeven, the chance of reaching it, where the numbers point, and a PDF report', span: 12, cls: 'an-pos' });
  const PS = (getMe().pos || {})[id] || {};
  const iQ = h('input', { type: 'number', min: 0, step: 1, value: PS.q || '', placeholder: 'e.g. 100', 'aria-label': 'Shares held' });
  const iAvg = h('input', { type: 'number', min: 0, step: 0.05, value: PS.avg || '', placeholder: 'e.g. ' + n2(px), 'aria-label': 'Average buy price' });
  const iMtf = h('input', { type: 'checkbox', 'aria-label': 'Bought with margin funding (MTF)' }); iMtf.checked = !!PS.mtf;
  const iOwn = h('input', { type: 'number', min: 5, max: 100, step: 1, value: PS.own != null ? Math.round(PS.own * 100) : 50, 'aria-label': 'Own money in the trade, percent' });
  const iRate = h('input', { type: 'number', min: 0, max: 40, step: 0.01, value: PS.rate != null ? (PS.rate * 100).toFixed(2) : '14.99', 'aria-label': 'MTF interest, percent a year' });
  const iDate = h('input', { type: 'date', value: PS.buyDate || '', max: today, 'aria-label': 'Buy date' });
  const mtfBox = h('div', { class: 'an-plan-in an-mtf' }, fld('Your own money in the trade (%)', iOwn, 'the rest is funded by the broker'), fld('MTF interest (% a year)', iRate, 'Angel One and Groww 14.99%, check yours'), fld('Bought on (optional)', iDate, 'to count the interest so far'));
  const posOut = h('div', { class: 'an-plan-out' });
  const repMsg = h('span', { class: 'sub' });
  const readPos = () => ({ q: Math.max(0, Math.floor(+iQ.value || 0)), avg: Math.max(0, +iAvg.value || 0), mtf: iMtf.checked, own: Math.min(1, Math.max(0.05, (+iOwn.value || 50) / 100)), rate: Math.max(0, (+iRate.value || 0) / 100), buyDate: iDate.value || null });
  let posCtx = null;
  const ctxP = (async () => {
    const liqF = await liqP;
    const { analysePosition } = await import('../lib/position.js');
    return { analysePosition, X: { id, name: s1.name, u, B, N, raw, cal, f, deliv, news, iv: iv && iv.rows ? iv.rows[id] : null, fut, scores, deals, liq: liqF && liqF.rows ? liqF.rows[id] : null, divs, today } };
  })();
  async function posCalc() {
    const P = readPos();
    mtfBox.style.display = P.mtf ? '' : 'none';
    setMe({ pos: { ...(getMe().pos || {}), [id]: P.q > 0 ? P : undefined } });
    if (!N) { posOut.innerHTML = ''; posOut.append(read('NIFTY 50 prices are needed for this panel and did not load.')); return; }
    posCtx = posCtx || (await ctxP);
    const R = posCtx.analysePosition(posCtx.X, P.q > 0 && P.avg > 0 ? P : null);
    posOut.innerHTML = '';
    const rd = R.read;
    const kp = [];
    if (R.E) {
      const E = R.E, o3 = R.odds.find((x) => x.H === 3), o5 = R.odds.find((x) => x.H === 5);
      kp.push({ l: 'Gain or loss on the price', v: inr0(E.gross), d: `${spct(px / E.avg - 1, 2)} on ${E.q.toLocaleString('en-IN')} shares`, tone: E.gross >= 0 ? 'pos' : 'neg' },
        { l: 'If sold now, after all costs', v: inr0(E.netNow), d: `charges${E.mtf && E.intSoFar ? ' and interest' : ''} included`, tone: E.netNow >= 0 ? 'pos' : 'neg' },
        { l: 'Breakeven price', v: rupee(E.be0), d: `${spct(R.need0, 2)} from here${E.mtf ? ` · interest ${inr0(E.perDay)} a day` : ''}` },
        { l: 'Breakeven within 3 / 5 days', v: `${pct(o3.hist, 0)} / ${pct(o5.hist, 0)}`, d: `past cases · formula ${pct(o3.formula, 0)} / ${pct(o5.formula, 0)}` });
    }
    kp.push({ l: 'Readings for the next few days', v: rd.dir > 0 ? 'Lean up' : rd.dir < 0 ? 'Lean down' : 'Mixed', d: `${rd.up} up, ${rd.dn} down of ${rd.avail}`, tone: rd.dir > 0 ? 'pos' : rd.dir < 0 ? 'neg' : '' },
      { l: 'Tomorrow, 2 days in 3', v: `${rupee(R.tom.lo68)} to ${rupee(R.tom.hi68)}`, d: `closed higher on ${pct(R.tom.upAll, 0)} of past days` },
      { l: 'Correlation with NIFTY 50', v: R.mkt.c250 != null ? R.mkt.c250.toFixed(2) : '–', d: `beta ${R.mkt.beta != null ? R.mkt.beta.toFixed(2) : '–'} · last year` });
    posOut.append(kpis(kp));
    posOut.append(h('div', { class: 'an-stand' }, ...rd.F.map((x) => h('div', { class: 'an-s ' + (x.s > 0 ? 'pos' : x.s < 0 ? 'neg' : 'mid') }, h('b', {}, `${x.name}: ${x.s > 0 ? 'up' : x.s < 0 ? 'down' : 'neither'}`), h('p', {}, x.txt)))));
    const rg = R.record[R.record.nowG];
    if (rg && R.record.all) posOut.append(read(`On ${id}'s own history, days with a similar price reading were followed by a higher price five days later ${pct(rg.up5, 0)} of the time (all days: ${pct(R.record.all.up5, 0)}). ${R.record.useful ? 'The readings have had a small edge on this stock.' : 'The readings have not had a clear edge on this stock, so treat them as a description, not a forecast.'}`));
    return R;
  }
  const goRep = async (kind) => {
    repMsg.textContent = 'Writing the report…';
    try {
      const R = await posCalc();
      const { positionDoc } = await import('../lib/report_pos.js');
      const doc = positionDoc(R);
      const stem = `FinZoid-${R.E ? 'position' : 'stock'}-report-${id}-${R.date}`;
      if (kind === 'pdf') { const { renderPDF } = await import('../lib/report_pdf.js'); await saveBlob(stem + '.pdf', await renderPDF(doc), 'application/pdf'); }
      else { const { renderTeX } = await import('../lib/report_tex.js'); await saveBlob(stem + '.tex', new TextEncoder().encode(renderTeX(doc)), 'application/x-tex'); }
      repMsg.textContent = 'Done.';
    } catch (e) { console.error(e); repMsg.textContent = 'Could not build the report: ' + (e.message || e); }
  };
  [iQ, iAvg, iOwn, iRate, iDate].forEach((x) => x.addEventListener('change', posCalc));
  iMtf.addEventListener('change', posCalc);
  if (!isIdx) {
    pPos.body.append(h('div', { class: 'an-plan-in' }, fld('Shares you hold', iQ, 'leave empty for a report on the stock alone'), fld('Average buy price (Rs)', iAvg, 'as shown by your broker'),
      h('label', { class: 'an-f an-chk' }, h('span', {}, 'Bought with margin (MTF)'), iMtf)), mtfBox, posOut,
      h('div', { class: 'an-alert' }, button('Download report (PDF)', () => goRep('pdf'), 'sm primary'), button('LaTeX source (.tex)', () => goRep('tex'), 'sm'), repMsg),
      h('p', { class: 'faint an-note' }, 'The position stays on this device and in your account; the report is built on this device. Readings and past odds describe the data; they are not advice to buy, hold or sell.'));
  }

  // ---------------------------------------------------------------- what stands out
  const pStand = panel({ title: 'What stands out', sub: `${stand.length} readings from the data below · not advice`, span: 12, cls: 'an-stand-p' });
  pStand.body.append(stand.length ? h('div', { class: 'an-stand' }, ...stand.map((x) => h('div', { class: 'an-s ' + x.t }, h('b', {}, x.h), h('p', {}, x.p))))
    : read('Not enough data on this symbol for readings.'));

  // ---------------------------------------------------------------- dividends panel
  const pDiv = panel({ title: 'Dividends and ex-dates', sub: divRows.length ? `${divRows.length} dividends since ${divRows[divRows.length - 1].d.slice(0, 4)}` : '', span: 12 });
  if (isIdx) pDiv.body.append(read('An index pays no dividend of its own.'));
  else if (!divRows.length) pDiv.body.append(read(`No dividend found for ${id} since 2015 in the price data.`));
  else {
    const rat = median(divRows.map((x) => x.ratio).filter((x) => isFinite(x) && Math.abs(x) < 20));
    const recs = divRows.filter((x) => x.rec != null).map((x) => x.rec);
    const exAdj = median(divRows.map((x) => (x.ex != null ? x.ex + x.y : null)).filter((x) => x != null));
    pDiv.body.append(kpis([
      { l: 'Next ex-date', v: nextEx ? dday(nextEx.d) : 'Not announced', d: nextEx ? (nextEx.amt ? `Rs ${n2(nextEx.amt)} a share` : 'amount not known yet') : usual.length ? `usually in ${usual.join(', ')}` : '' },
      { l: 'Paid in the last 12 months', v: ttm ? rupee(ttm) : '–', d: ttm ? `${pct(ttm / px, 2)} of today's price · ${last12.length} payment${last12.length === 1 ? '' : 's'}` : '' },
      { l: 'Ex-date fall, as % of the dividend', v: rat != null ? `${(rat * 100).toFixed(0)}%` : '–', d: 'median; 100% means the price fell by exactly the dividend' },
      { l: 'Days to win the dividend back', v: recs.length ? String(median(recs)) : '–', d: recs.length ? `median trading days to close at or above the day before (${recs.filter((x) => x <= 5).length} of ${recs.length} within 5)` : '' },
      { l: 'Ex-date move against NIFTY', v: exAdj != null ? spct(exAdj, 2) : '–', d: 'median, with the dividend added back: above 0 means it fell by less than the dividend' },
    ]));
    if (cap.length >= 3) pDiv.body.append(read(`Buying 3 trading days before the ex-date and selling 3 days after, with the dividend and about 0.25% of charges: average ${spct(mean(cap), 2)}, positive in ${cap.filter((x) => x > 0).length} of ${cap.length} cases. Dividends are taxed at your income-tax slab, so after tax this usually earns less.`));
    pDiv.body.append(table({ columns: [
      { key: 'd', label: 'Ex-date', fmt: (v) => dshort(v) }, { key: 'amt', label: 'Dividend', num: true, fmt: (v) => rupee(v) }, { key: 'y', label: 'Yield', num: true, fmt: (v) => pct(v, 2) },
      { key: 'gap', label: 'Opening gap', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'move', label: 'Close vs day before', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
      { key: 'nifty', label: 'NIFTY that day', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
      { key: 'ratio', label: 'Fall ÷ dividend', num: true, fmt: (v) => (isFinite(v) ? (v * 100).toFixed(0) + '%' : '–') },
      { key: 'rec', label: 'Days to recover', num: true, fmt: (v, r) => (v != null ? String(v) : r.recOpen ? 'not yet' : '> 120') }],
    rows: divRows.slice(0, 12), maxHeight: 0 }));
    pDiv.body.append(h('p', { class: 'faint an-note' }, 'Dividends are worked out from the gap between the plain and dividend-adjusted closes, per share as the stock trades today (after any later split or bonus). The next ex-date comes from the company data and may be missing until the company announces it.'));
  }

  // ---------------------------------------------------------------- buying and selling panel
  const pFlow = panel({ title: 'Buying and selling', sub: 'Delivery, volume and today\'s trading', span: 12 });
  const cDel = chartBox('an-del');
  if (delivInfo) {
    const { pts, last, avg20, upD, dnD } = delivInfo;
    pFlow.body.append(kpis([
      { l: `Delivery on ${last ? dday(last.d) : '–'}`, v: last ? last.p.toFixed(1) + '%' : '–', d: avg20 ? `20-day average ${avg20.toFixed(1)}%` : '', tone: last && avg20 ? (last.p > avg20 * 1.25 ? 'pos' : '') : '' },
      { l: 'Delivery on up days', v: upD != null ? upD.toFixed(1) + '%' : '–', d: 'last 20 sessions' },
      { l: 'Delivery on down days', v: dnD != null ? dnD.toFixed(1) + '%' : '–', d: upD != null && dnD != null ? (upD > dnD + 3 ? 'higher on up days: buyers hold more' : dnD > upD + 3 ? 'higher on down days: sellers are serious' : 'about the same') : '' },
      press ? { l: 'Up-day volume ÷ down-day volume', v: press.ratio != null ? press.ratio.toFixed(2) + '×' : '–', d: 'last 20 sessions; above 1 = more volume on rising days' } : null,
      press ? { l: 'Where closes sat in the day\'s range', v: press.clv != null ? (press.clv > 0.2 ? 'Near the high' : press.clv < -0.2 ? 'Near the low' : 'Middle') : '–', d: press.clv != null ? `average ${press.clv >= 0 ? '+' : ''}${press.clv.toFixed(2)} on a scale from −1 (low) to +1 (high)` : '' } : null,
    ].filter(Boolean)), cDel);
    draw(cDel, [bars(pts.map((x) => x.d), pts.map((x) => x.p), 'Delivery %', pts.map((x) => (x.ch > 0 ? withAlpha(c.pos, 0.75) : x.ch < 0 ? withAlpha(c.neg, 0.75) : c.faint)), { hovertemplate: '%{x}: %{y:.1f}% delivered<extra></extra>' }),
      line(pts.map((x) => x.d), T.sma(pts.map((x) => x.p), 20), '20-day average', c.accent, { hovertemplate: '%{y:.1f}%<extra>20-day average</extra>' })],
    { yaxis: { title: { text: 'Delivered (% of traded)' }, ticksuffix: '%' }, showlegend: true, legend: { orientation: 'h', y: 1.12 }, bargap: 0.25 });
    cDel.after(h('p', { class: 'faint an-note' }, 'Bars are green on days the price rose and red on days it fell. High delivery on green days means buyers kept the shares.'));
  } else pFlow.body.append(read('No delivery figures for this symbol (NSE publishes them for shares and ETFs, not indices).'));
  if (intra) pFlow.body.append(kpis([
    { l: 'Today: volume on rising 5-minute bars', v: intra.buyShare != null ? pct(intra.buyShare, 0) : '–', d: `${intra.bars} bars so far`, tone: intra.buyShare >= 0.55 ? 'pos' : intra.buyShare <= 0.45 ? 'neg' : '' },
    { l: "Today's average traded price (VWAP)", v: rupee(intra.vwap), d: px > intra.vwap ? 'price is above it' : 'price is below it', tone: px > intra.vwap ? 'pos' : 'neg' },
    volNote ? { l: 'Volume so far against a full normal day', v: volNote.vr.toFixed(2) + '×', d: '20-day average' } : null,
  ].filter(Boolean)));
  else if (volNote && !volNote.partial) pFlow.body.append(read(`Last session's volume was ${volNote.vr.toFixed(2)} times the 20-day average.${isOpen('in') ? '' : ' During market hours this panel also shows how much of today\'s volume came on rising bars and the day\'s average traded price.'}`));
  pFlow.body.append(h('p', { class: 'faint an-note' }, 'Why not the live buy and sell queue? The exchange order book (pending buy and sell quantities) is not published for free, and it changes in seconds: large orders are often placed and cancelled, so "more buyers than sellers" in the queue is a weak signal. Delivery and volume record what actually traded.'));

  // ---------------------------------------------------------------- futures panel
  let pFo = null;
  if (fo) {
    pFo = panel({ title: 'Futures and options', sub: `Open positions in ${id} futures, from NSE`, span: 12 });
    const ivr = fo.ivr;
    pFo.body.append(kpis([
      { l: `Last session (${dday(fo.l.d)})`, v: fo.l.lab, d: `futures ${spct(fo.l.dp, 2)}, open positions ${spct(fo.l.doi, 1)}`, tone: fo.l.lab === 'Long build-up' || fo.l.lab === 'Short covering' ? 'pos' : fo.l.lab === 'Little change' ? '' : 'neg' },
      { l: 'Open positions, last 5 sessions', v: fo.oi5 != null ? spct(fo.oi5, 1) : '–', d: fo.p5 != null ? `futures price ${spct(fo.p5, 1)} over the same days` : '' },
      { l: 'Futures over the share price', v: fo.basis != null ? spct(fo.basis, 2) : '–', d: fo.ann != null ? `${spct(fo.ann, 1)} a year to expiry on ${dshort(fo.l.exp)}` : '' },
      ivr ? { l: 'Volatility priced in options', v: ivr.iv != null ? ivr.iv.toFixed(1) + '%' : '–', d: ivr.rank != null ? `IV rank ${ivr.rank.toFixed(0)} of 100 over a year · realised 20 days ${ivr.rv20 != null ? ivr.rv20.toFixed(1) + '%' : '–'}` : '' } : null,
      { l: 'Lot size', v: fo.l.lot ? fo.l.lot.toLocaleString('en-IN') : '–', d: fo.l.lot ? `one lot ≈ ${inr0(fo.l.lot * px)}` : '' },
    ].filter(Boolean)));
    pFo.body.append(table({ columns: [{ key: 'd', label: 'Session', fmt: (v) => dshort(v) }, { key: 'f', label: 'Futures close', num: true, fmt: (v) => n2(v) }, { key: 'dp', label: 'Price change', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
      { key: 'oi', label: 'Open positions (shares)', num: true, fmt: (v) => Math.round(v).toLocaleString('en-IN') }, { key: 'doi', label: 'Change', num: true, fmt: (v) => spct(v, 1) }, { key: 'lab', label: 'Reading' }], rows: fo.out.slice(0, 8), maxHeight: 0 }),
    h('p', { class: 'faint an-note' }, 'Rising prices with rising open positions = long build-up (new buyers); falling prices with rising positions = short build-up (new sellers); rising prices with falling positions = short covering; falling prices with falling positions = long unwinding. All three expiries are added together.'));
  }

  // ---------------------------------------------------------------- bulk and block deals in this stock
  const pDeals = panel({ title: 'Bulk and block deals', sub: deals && deals.days && deals.days.length ? `${id} since ${dshort(deals.days[0])}` : '', span: 12, flush: !!myDeals.length });
  if (myDeals.length) {
    const net = myDeals.reduce((a, x) => a + (x.side === 'B' ? x.val : -x.val), 0);
    pDeals.body.append(table({ columns: [{ key: 'd', label: 'Date', fmt: (v) => dshort(v) }, { key: 'kind', label: 'Type', fmt: (v) => (v === 'bulk' ? 'Bulk' : 'Block') }, { key: 'who', label: 'Client' },
      { key: 'side', label: 'Side', fmt: (v) => (v === 'B' ? 'Buy' : 'Sell'), cls: (v) => (v === 'B' ? 'pos' : 'neg') }, { key: 'qty', label: 'Shares', num: true, fmt: (v) => v.toLocaleString('en-IN') },
      { key: 'px', label: 'Price', num: true, fmt: (v) => n2(v) }, { key: 'val', label: 'Value', num: true, fmt: (v) => 'Rs ' + (v / 1e7).toFixed(2) + ' cr' }], rows: myDeals.slice(0, 15), maxHeight: 0 }),
    h('p', { class: 'faint an-note', style: { padding: '0 14px 12px' } }, `Net of all listed deals: ${net >= 0 ? 'bought' : 'sold'} about Rs ${Math.abs(net / 1e7).toFixed(1)} crore. A bulk deal is a client trading more than 0.5% of the company's shares in a day; a block deal is a large single trade in the separate block window. One side of every deal is a seller, so a big buyer is not by itself a reason to buy.`));
  } else pDeals.body.append(read(deals && deals.days && deals.days.length ? `No bulk or block deals in ${id} since ${dshort(deals.days[0])}, the first session FinZoid kept. NSE publishes only the latest day, so this list grows by one session each evening.` : 'Deal data is not available yet.'));

  // ---------------------------------------------------------------- price levels
  const lastI = B0.c.length - 1, H = B0.h[lastI], Lo = B0.l[lastI], C = B0.c[lastI];
  const P = (H + Lo + C) / 3;
  const hi20 = Math.max(...B0.h.slice(-20)), lo20 = Math.min(...B0.l.slice(-20)), hi52 = Math.max(...B0.h.slice(-252)), lo52 = Math.min(...B0.l.slice(-252));
  const lv = [
    ['52-week high', hi52], ['20-day high', hi20], ['Pivot R2', P + (H - Lo)], ['Pivot R1', 2 * P - Lo], ['Pivot', P], ['Pivot S1', 2 * P - H], ['Pivot S2', P - (H - Lo)], ['20-day low', lo20], ['52-week low', lo52],
    ['20-day average', sma20[n]], ['50-day average', sma50[n]], ['200-day average', sma200[n]],
  ].filter((x) => x[1] != null && isFinite(x[1])).map(([l, v]) => ({ l, v, d: v / px - 1 })).sort((a, b) => b.v - a.v);
  const pLev = panel({ title: 'Price levels', sub: `Pivots from the ${dday(B0.D[lastI])} session`, span: 6, flush: true });
  pLev.body.append(table({ columns: [{ key: 'l', label: 'Level', nosort: true }, { key: 'v', label: 'Price', num: true, nosort: true, fmt: (v) => n2(v) }, { key: 'd', label: 'From now', num: true, nosort: true, fmt: (v) => spct(v, 1), cls: (v) => (v >= 0 ? 'pos' : 'neg') }],
    rows: lv, maxHeight: 0, rowClass: (r) => (Math.abs(r.d) < atrP ? 'an-near' : '') }));

  // ---------------------------------------------------------------- company
  const pCo = panel({ title: f ? 'Company' : 'Readings', sub: f ? 'Yahoo Finance company data' : '', span: 6 });
  if (f) {
    const kv = [
      ['Market value', f.mcap ? 'Rs ' + Math.round(f.mcap).toLocaleString('en-IN') + ' cr' : '–'], ['P/E (last 12 months)', f.pe ? f.pe.toFixed(1) : '–'], ['P/E (next 12 months)', f.fpe ? f.fpe.toFixed(1) : '–'],
      ['Price / book', f.pb ? f.pb.toFixed(2) : '–'], ['Return on equity', f.roe != null ? pct(f.roe, 1) : '–'], ['Debt / equity', f.de != null ? f.de.toFixed(2) : '–'],
      ['Dividend yield', f.dy != null ? pct(f.dy, 2) : '–'], ['Revenue growth (year)', f.revg != null ? spct(f.revg, 1) : '–'], ['Profit growth (year)', f.epsg != null ? spct(f.epsg, 1) : '–'],
      ['Next results', f.res ? dshort(f.res) + (f.res_est ? ' (estimated)' : '') : '–'], ['Typical day range (ATR 14)', `${rupee(atr[n])} · ${pct(atrP, 1)}`], ['RSI 14', rsi[n] != null ? rsi[n].toFixed(0) : '–'],
    ];
    pCo.body.append(h('div', { class: 'kv' }, ...kv.flatMap(([a, b]) => [h('div', {}, a), h('div', {}, b)])));
  } else pCo.body.append(h('div', { class: 'kv' }, h('div', {}, 'Typical day range (ATR 14)'), h('div', {}, `${rupee(atr[n])} · ${pct(atrP, 1)}`), h('div', {}, 'RSI 14'), h('div', {}, rsi[n] != null ? rsi[n].toFixed(0) : '–')));

  // ---------------------------------------------------------------- news panel
  const pNews = panel({ title: 'News', sub: items.length ? `${items.length} headline${items.length === 1 ? '' : 's'} naming ${id} in 30 days` : '', span: 12 });
  pNews.body.append(items.length ? h('div', { class: 'an-news' }, ...items.slice(0, 10).map((x) => h('a', { class: 'fp-story', href: x.link, target: '_blank', rel: 'noopener' },
    h('span', { class: 'src' }, h('i', { class: 'td ' + (x.s > 0.2 ? 'pos' : x.s < -0.2 ? 'neg' : 'mid') }), `${x.source} · ${dshort(String(x.time).slice(0, 10))} · tone ${x.s > 0 ? '+' : ''}${(+x.s).toFixed(2)}`),
    h('span', { class: 'tt' }, x.title))))
    : read(`No headlines naming ${id} in the last 30 days in FinZoid's news feeds.`));

  root.append(h('div', { class: 'grid an' }, h('div', { class: 's12' }, ctl), ideas(deliv, fund, uni, today, deals), h('div', { class: 's12' }, head), isIdx ? null : pPos.el, pStand.el, pPlan.el, pDiv.el, pFlow.el, pFo ? pFo.el : null, isIdx ? null : pDeals.el, pLev.el, pCo.el, pNews.el,
    h('div', { class: 's12' }, read('Everything on this page is a reading of past prices, published data and headlines, worked out by fixed rules. It is not a recommendation to buy or sell. Prices are delayed by about 15 minutes during market hours.'))));
  plan();
  if (!isIdx) posCalc().catch((e) => console.error(e));
}
