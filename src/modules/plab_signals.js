// Portfolio Lab, Signals tab: each holding checked against the rules you pick, your buy price and today's market.
// Outputs are mechanical results of the rules shown, with each rule's past record on that holding; not advice.
import { h, panel, kpis, table, read, seg, numInput } from '../lib/ui.js';
import { load } from '../lib/data.js';
import { pct, spct, fmt } from '../lib/format.js';
import * as E from '../lib/pengine.js';
import * as T from '../lib/ta.js';
import { bars } from '../lib/bars.js';
import { ready as liveReady, withLive } from '../lib/live.js';
import { getMe } from '../lib/store.js';
import { modelView } from '../lib/panalysis.js';

export const SETS = {
  trend: { name: 'Trend follower', text: 'Holds what is in an uptrend and exits on a downtrend or a broken trailing stop. Adds only when the trend is up and RSI is below 70.' },
  swing: { name: 'Swing trader', text: 'Buys pull-backs inside uptrends (RSI below 35 above the 200-day average) and takes part of the gain when RSI is above 70.' },
  risk: { name: 'Risk manager', text: 'Ignores timing. Flags holdings that are too large, too volatile, carry most of the risk, or show credit or news stress.' },
};
const ORDER = { Exit: 0, Trim: 1, Watch: 2, Hold: 3, Add: 4 };

export async function barsFor(id) {
  if (id.startsWith('MF:')) {
    const m = await E.priceMap(id);
    const D = [...m.keys()], c = [...m.values()];
    return { id, D, o: c, h: c, l: c, c, v: null, ohlc: false };
  }
  return withLive(await bars(id), id);
}

// Market conditions: NIFTY's trend, breadth, India VIX and the news tone.
async function regime() {
  const [N, V, S, news] = await Promise.all([barsFor('NIFTY50'), barsFor('INDIAVIX').catch(() => null), load('insights/ta_scan').catch(() => null), load('news').catch(() => null)]);
  const n = N.c.length - 1, s50 = T.sma(N.c, 50)[n], s200 = T.sma(N.c, 200)[n], x = N.c[n];
  const vix = V ? V.c[V.c.length - 1] : null;
  const vv = V ? V.c.slice(-252) : [];
  const vixPct = V ? vv.filter((v) => v < vix).length / vv.length : null;
  const br = S ? S.breadth.a200 : null;
  const tone = news && news.daily && news.daily.length ? news.daily.slice(-5).reduce((a, d) => a + d[1], 0) / Math.min(5, news.daily.length) : null;
  const up = x > s200 && (br == null || br >= 50) && (vixPct == null || vixPct < 0.7);
  const down = x < s200 && (br == null || br < 45);
  return { x, s50, s200, d200: x / s200 - 1, vix, vixPct, br, tone, label: up ? 'Risk-on' : down ? 'Risk-off' : 'Mixed', date: N.D[n], live: N.live, news, credit: null };
}

export function judge(set, a, o) {
  const why = [];
  let v = 'Hold';
  const set1 = (x, r) => { if (ORDER[x] < ORDER[v]) v = x; why.push(r); }; // the most cautious output wins
  if (a.cost && a.px <= a.cost * (1 - o.stop)) set1('Exit', `${pct(1 - a.px / a.cost, 1)} below your buy price, past your ${pct(o.stop, 0)} stop-loss`);
  if (set === 'trend') {
    if (a.trend === 'down') set1('Exit', 'downtrend: below its 50- and 200-day averages');
    if (a.ch != null && a.px < a.ch && a.trend !== 'up') set1('Exit', 'closed below the chandelier stop (3 ATRs under the 22-day high)');
    if (a.trend === 'mixed' && a.px < a.s50) set1('Watch', 'below its 50-day average: the trend is weakening');
    if (a.w > o.maxW) set1('Trim', `${pct(a.w, 0)} of the portfolio, above your ${pct(o.maxW, 0)} cap`);
    if (v === 'Hold' && a.trend === 'up' && a.rsi < 70 && a.r6 > 0 && a.w < o.maxW) { v = 'Add'; why.push('uptrend, six-month return positive, RSI below 70'); }
    if (v === 'Hold' && a.trend === 'up') why.push(a.rsi >= 70 ? `uptrend but RSI ${fmt(a.rsi, 0)}: stretched, not a time to add` : 'uptrend');
  } else if (set === 'swing') {
    if (a.px < a.s200) set1('Watch', 'below its 200-day average: dip-buying rules stand aside');
    if (a.rsi > 70 || a.pb > 1) set1('Trim', `stretched (RSI ${fmt(a.rsi, 0)}${a.pb > 1 ? ', above the upper Bollinger band' : ''}): take part of the gain`);
    if (v === 'Hold' && a.px > a.s200 && a.rsi < 35) { v = 'Add'; why.push(`pulled back (RSI ${fmt(a.rsi, 0)}) inside an uptrend`); }
    if (v === 'Hold') why.push(`RSI ${fmt(a.rsi, 0)}: neither stretched nor oversold`);
  } else {
    if (a.credit === 'hi') set1('Exit', 'credit watch: market-implied default probability is high');
    if (a.w > o.maxW) set1('Trim', `${pct(a.w, 0)} of the portfolio, above your ${pct(o.maxW, 0)} cap`);
    if (a.rc != null && a.rc > Math.max(0.15, 1.5 * a.w)) set1('Trim', `carries ${pct(a.rc, 0)} of the portfolio's risk on ${pct(a.w, 0)} of its value`);
    if (a.volRatio != null && a.volRatio > 1.5) set1('Watch', `recent volatility is ${fmt(a.volRatio, 1)} times its one-year average`);
    if (a.credit === 'up') set1('Watch', 'credit watch: default probability has risen sharply in six months');
    if (a.news != null && a.news <= -0.3 && a.newsN >= 2) set1('Watch', `${a.newsN} recent headlines with negative tone`);
    if (a.ivRank != null && a.ivRank > 80) set1('Watch', `options price unusually high volatility (IV rank ${fmt(a.ivRank, 0)})`);
    if (v === 'Hold') why.push('no risk flags');
  }
  return { v, why };
}

// The timing part of each rule set, tested on the holding's own history over five years.
function record(set, B) {
  if (set === 'risk') return null;
  const c = B.c, s50 = T.sma(c, 50), s200 = T.sma(c, 200), r = T.rsi(c, 14);
  const sig = set === 'trend'
    ? { enter: c.map((x, i) => s50[i] != null && s200[i] != null && x > s50[i] && s50[i] > s200[i]), exit: c.map((x, i) => s50[i] != null && s200[i] != null && x < s50[i] && s50[i] < s200[i]) }
    : { enter: c.map((x, i) => s200[i] != null && x > s200[i] && r[i] != null && r[i] < 35), exit: c.map((x, i) => (r[i] != null && r[i] > 70) || (s200[i] != null && x < s200[i])) };
  if (c.length < 400) return null;
  const bt = T.backtest(B, sig, { start: Math.max(260, c.length - 1260), cost: 0.0017, cash: 0.065, trail: set === 'trend' && B.ohlc ? 3 : 0 });
  return { sh: bt.stats.sharpe, bh: bt.bhStats.sharpe, cagr: bt.stats.cagr, bcagr: bt.bhStats.cagr };
}

// Rule outputs for every holding, used by this tab, the Decisions tab and the report.
export async function computeSignals(P, L) {
  await liveReady();
  const o = { set: 'trend', stop: 0.15, maxW: 0.25, ...(L.sig || {}) };
  const costs = L.cost || {};
  const port = getMe2();
  const [R, credit, iv, MV] = await Promise.all([regime(), load('insights/credit_watch').catch(() => null), load('insights/iv_latest').catch(() => null), modelView(P)]);
  const rc = E.riskContrib(P.A.R, P.w).share;
  const cut = Date.now() - 4 * 864e5;
  const rows = await Promise.all(P.ids.map(async (id, k) => {
    const name = P.M.byId.get(id)?.name || id;
    let B;
    try { B = await barsFor(id); } catch (e) { return { id, name, v: 'Hold', why: ['no price history'], w: P.w[k] }; }
    const n = B.c.length - 1, px = B.c[n];
    const s50 = T.sma(B.c, 50)[n], s200 = T.sma(B.c, 200)[n], rsi = T.rsi(B.c)[n], bb = T.bollinger(B.c);
    const trend = s200 == null ? 'mixed' : px > s50 && s50 > s200 ? 'up' : px < s50 && s50 < s200 ? 'down' : 'mixed';
    const ch = B.ohlc ? T.chandelier(B.h, B.l, B.c)[n] : null;
    const r = []; for (let i = Math.max(1, n - 252); i <= n; i++) r.push(Math.log(B.c[i] / B.c[i - 1]));
    const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
    const volRatio = r.length > 60 ? sd(r.slice(-20)) / sd(r) : null;
    const cr = credit && credit.rows.find((x) => x.s === id);
    const items = R.news && !id.includes(':') ? R.news.items.filter((it) => (it.cos || []).includes(id) && (it.cos || []).length <= 2 && Date.parse(it.time) >= cut) : [];
    const cost = costs[id]?.p || port[id] || null;
    const a = { px, cost, trend, s50, s200, rsi, pb: bb.pctB[n], ch, r6: n > 126 ? px / B.c[n - 126] - 1 : 0, w: P.w[k], rc: rc[k], volRatio,
      credit: cr ? (cr.flag_hi ? 'hi' : cr.flag_up ? 'up' : null) : null, news: items.length ? items.reduce((x, it) => x + it.s, 0) / items.length : null, newsN: items.length,
      ivRank: iv && iv.rows[id] ? iv.rows[id].rank : null };
    const j = judge(o.set, a, o);
    const bd = costs[id]?.d;
    let tax = null;
    if (bd && cost && !id.startsWith('US:')) {
      const held = Math.round((Date.parse(B.D[n]) - Date.parse(bd)) / 864e5);
      const lt = new Date(Date.parse(bd) + 366 * 864e5).toISOString().slice(0, 10);
      tax = held > 365 ? 'long-term: gains taxed at 12.5% above Rs 1.25 lakh a year' : px > cost ? `short-term until ${lt} (${365 - held} days): gains taxed at 20% before that, 12.5% after` : 'short-term loss: can be set off against other gains';
    }
    return { id, name, px, d1: n ? px / B.c[n - 1] - 1 : null, cost, pnl: cost ? px / cost - 1 : null, trend, rsi, w: P.w[k], v: j.v, why: j.why, rec: record(o.set, B), tax, live: !!B.live, mdl: MV ? MV.rows[k] : null };
  }));
  rows.sort((x, y) => ORDER[x.v] - ORDER[y.v] || y.w - x.w);
  return { o, R, rows, MV, set: SETS[o.set] };
}

export async function signals(root, P, c, { getLab, setLab, rerender }) {
  const L = getLab();
  const { o, R, rows, MV } = await computeSignals(P, L);
  const costs = L.cost || {};
  const port = getMe2();
  const save = (patch) => { setLab({ sig: { ...o, ...patch } }); rerender(); };
  const ctl = h('div', { class: 'plab-goal' },
    seg({ label: 'Rules', options: Object.entries(SETS).map(([k, s]) => [k, s.name]), value: o.set, onChange: (v) => save({ set: v }) }),
    numInput({ label: 'Stop-loss below your buy price', value: +(o.stop * 100).toFixed(1), suffix: '%', onChange: (v) => save({ stop: Math.max(1, Math.min(90, v)) / 100 }) }),
    numInput({ label: 'Largest weight allowed', value: +(o.maxW * 100).toFixed(1), suffix: '%', onChange: (v) => save({ maxW: Math.max(2, Math.min(100, v)) / 100 }) }));

  const cnt = (v) => rows.filter((r) => r.v === v).length;
  const k = kpis([
    { l: 'Market', v: R.label, d: `NIFTY ${spct(R.d200, 1)} vs its 200-day average`, tone: R.label === 'Risk-on' ? 'pos' : R.label === 'Risk-off' ? 'neg' : '' },
    { l: 'Breadth', v: R.br == null ? '–' : pct(R.br / 100, 0), d: 'NIFTY 100 stocks above their 200-day average', tone: R.br >= 50 ? 'pos' : 'neg' },
    { l: 'India VIX', v: R.vix == null ? '–' : fmt(R.vix, 1), d: R.vixPct == null ? '' : `higher than on ${pct(R.vixPct, 0)} of days in the past year`, tone: R.vixPct > 0.7 ? 'neg' : '' },
    { l: 'News tone, 5 days', v: R.tone == null ? '–' : fmt(R.tone, 2), d: 'FinBERT score of market headlines, −1 to +1', tone: R.tone > 0.05 ? 'pos' : R.tone < -0.05 ? 'neg' : '' },
    { l: 'Rule outputs', v: `${cnt('Add')} add · ${cnt('Hold')} hold`, d: `${cnt('Watch')} watch · ${cnt('Trim')} trim · ${cnt('Exit')} exit`, tone: cnt('Exit') ? 'neg' : '' },
  ]);

  const tone = (v) => ({ Add: 'pos', Hold: '', Watch: 'warn', Trim: 'warn', Exit: 'neg' }[v]);
  const pS = panel({ title: `${SETS[o.set].name}: what the rules say`, sub: `${R.live ? 'with today\'s delayed prices' : `close of ${R.date}`} · rules decided on the last price`, span: 12, flush: true, cls: 'wrapcells' });
  pS.body.append(table({ columns: [
    { key: 'name', label: 'Holding', fmt: (v, r) => h('a', { href: `#/tech/chart?s=${encodeURIComponent(r.id)}` }, v) },
    { key: 'px', label: 'Price', num: true, fmt: (v, r) => (r.id.startsWith('US:') ? '$' : '') + fmt(v, 2) }, { key: 'd1', label: 'Day', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'pnl', label: 'vs your buy', num: true, fmt: (v) => (v == null ? '–' : spct(v, 1)), cls: (v) => (v == null ? '' : v >= 0 ? 'pos' : 'neg') },
    { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v, 0) }, { key: 'trend', label: 'Trend', cls: (v) => (v === 'up' ? 'pos' : v === 'down' ? 'neg' : '') }, { key: 'rsi', label: 'RSI', num: true, fmt: (v) => fmt(v, 0) },
    { key: 'v', label: 'Rules say', cls: (v) => tone(v) + ' strong' },
    { key: 'why', label: 'Why', nosort: true, fmt: (v, r) => [v.join('; '), r.tax ? `Tax: ${r.tax}.` : ''].filter(Boolean).join('. ') },
    { key: 'mdl', label: `Algo model (${MV ? MV.asof : 'n/a'})`, nosort: true, fmt: (v) => (v && v.cov ? h('a', { href: '#/plab/outlook', title: `Rank ${Math.round(v.rank * 100)}% of ${MV.n} NIFTY 100 stocks` }, `${v.qn} · ${Math.round(v.rank * 100)}%`) : '–'), cls: (v) => (v && v.cov ? (v.q >= 4 ? 'pos' : v.q <= 2 ? 'neg' : '') : '') },
    { key: 'rec', label: 'Rule vs holding, 5 years (Sharpe)', num: true, nosort: true, fmt: (v) => (v ? `${fmt(v.sh, 2)} vs ${fmt(v.bh, 2)}` : '–'), cls: (v) => (v ? (v.sh > v.bh ? 'pos' : 'neg') : '') }],
    rows, maxHeight: 0 }));

  // buy prices and dates
  const pC = panel({ title: 'Your buy prices and dates', sub: 'Optional. Used for the stop-loss, the gain or loss and the tax note. Saved with your holdings.', span: 12, flush: true });
  pC.body.append(table({ columns: [{ key: 'name', label: 'Holding' }, { key: 'px', label: 'Price now', num: true, fmt: (v) => fmt(v, 2) },
    { key: 'cost', label: 'Your average buy price', nosort: true, fmt: (v, r) => { const i = h('input', { type: 'number', step: 'any', min: 0, value: costs[r.id]?.p ?? (port[r.id] || ''), class: 'plab-w', 'aria-label': `Buy price of ${r.name}` }); i.addEventListener('change', () => { const cc = { ...(getLab().cost || {}) }; cc[r.id] = { ...(cc[r.id] || {}), p: +i.value || null }; setLab({ cost: cc }); rerender(); }); return i; } },
    { key: 'bd', label: 'First bought on', nosort: true, fmt: (v, r) => { const i = h('input', { type: 'date', value: costs[r.id]?.d || '', class: 'plab-w', 'aria-label': `Date ${r.name} was bought` }); i.addEventListener('change', () => { const cc = { ...(getLab().cost || {}) }; cc[r.id] = { ...(cc[r.id] || {}), d: i.value || null }; setLab({ cost: cc }); rerender(); }); return i; } }],
    rows: rows.map((r) => ({ ...r, bd: '' })), maxHeight: 0 }));

  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, read(`<b>${SETS[o.set].name}.</b> ${SETS[o.set].text} The last column tests the timing part of these rules on each holding over five years, with charges: where the rule's Sharpe ratio is below the holding's own, the rule did not help on that holding.`)),
    h('div', { class: 's12' }, k), pS.el, pC.el, h('div', { class: 's12' }, read(
      'Add, Hold, Watch, Trim and Exit are the mechanical outputs of the rules described above, applied to public prices; they are not research or advice, and FinZoid is not registered with SEBI as an investment adviser or research analyst. Mutual funds use their daily NAV, so intraday and range-based checks do not apply to them. Delayed prices are from Yahoo Finance and can be up to about 15 minutes old.',
      'Buy prices come from the <a href="#/plab/track">Profit and loss</a> tab.',
      MV ? `<b>Algo model column.</b> The machine-learning model from <a href="#/algo">Algo Trader</a> ranks the NIFTY 100 stocks by the chance of beating the median stock over the next ${MV.horizon} trading days. Ranks are shown ${MV.delay} trading days late (as of ${MV.asof}), like the Algo Trader's open positions. The edge is small: since ${MV.from.slice(0, 4)}, the top fifth beat the bottom fifth by ${(MV.spread.mean * 100).toFixed(2)}% per ${MV.horizon} days on average (t = ${MV.spread.t.toFixed(2)}). Funds, gold, indices and US stocks are not ranked. Details on the <a href="#/plab/outlook">Outlook</a> tab.` : ''))));
}

function getMe2() {
  const out = {};
  for (const x of getMe().port || []) out[x.t] = x.p;
  for (const x of (getMe().lab || {}).h || []) if (x.p > 0) out[x.id] = x.p; // buy prices from the Profit and loss tab
  return out;
}
