// Technical Lab: charts with indicators, a daily NIFTY 100 scanner, a rule backtester and a guide to the evidence.
import { h, panel, kpis, table, chartBox, read, select, numInput, seg, check, button, downloadCSV } from '../lib/ui.js';
import { draw, colors, line, thin, bars as barT, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, spct, fmt } from '../lib/format.js';
import { getMe, setMe } from '../lib/store.js';
import * as T from '../lib/ta.js';
import { bars, slice } from '../lib/bars.js';
import { withLive, ready as liveReady } from '../lib/live.js';

export const meta = {
  title: 'Technical Lab',
  sub: 'Charts with indicators, a daily scanner, a strategy tester and the evidence on technical analysis.',
  tabs: [['chart', 'Chart'], ['scan', 'Scanner'], ['test', 'Strategy tester'], ['learn', 'How to read it']],
};

const DEF = { s: 'NIFTY50', per: '1y', style: 'candle', ov: ['s50', 's200', 'bb'], panes: ['vol', 'rsi', 'macd'], rule: 'ma', p: {}, stop: 0, trail: 0, take: 0, from: '2018', cost: null, cash: null, filt: 'all', grp: 'NIFTY 100' };
const getT = () => ({ ...DEF, ...(getMe().tech || {}) });
const setT = (patch) => setMe({ tech: { ...getT(), ...patch } });
const rerender = () => window.dispatchEvent(new CustomEvent('finzoid-rerender'));
const isUS = (id) => id.startsWith('US:');
const money = (id, v, d = 2) => (v == null || !isFinite(v) ? '–' : (isUS(id) ? '$' : 'Rs ') + Number(v).toLocaleString(isUS(id) ? 'en-US' : 'en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));

export async function render(root, tab, params = {}) {
  if (params.s) setT({ s: decodeURIComponent(params.s).toUpperCase().replace(/^US:/, 'US:') });
  await liveReady();
  const f = { chart, scan, test, learn }[tab] || chart;
  return f(root, colors());
}

let SYMS = null;
export async function symbols() {
  if (SYMS) return SYMS;
  const [u, us] = await Promise.all([load('portal/universe'), load('us/index').catch(() => ({ rows: [] }))]);
  SYMS = [...u.series.filter((x) => x.t !== 'USDINR').map((x) => ({ id: x.t, name: x.n, grp: x.g === 'NIFTY 100' || x.g === 'NIFTY 500' ? 'India' : x.g })),
    ...us.rows.map((r) => ({ id: 'US:' + r.t, name: r.n, grp: 'US' }))];
  return SYMS;
}

export function picker(syms, cur, onPick) {
  const dl = h('datalist', { id: 'tech-syms' }, ...syms.map((s) => h('option', { value: s.id }, `${s.name} · ${s.grp}`)));
  const i = h('input', { type: 'search', list: 'tech-syms', value: cur, placeholder: 'Symbol, e.g. TCS or US:AAPL', 'aria-label': 'Symbol' });
  const msg = h('span', { class: 'sub' });
  const go = () => { const v = i.value.trim().toUpperCase(); const s = syms.find((x) => x.id === v || x.id === 'US:' + v); if (s) onPick(s.id); else msg.textContent = 'Pick a symbol from the list.'; };
  i.addEventListener('change', go);
  return h('label', { class: 'ctl tech-sym' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Symbol')), i, dl, msg);
}

// weekends and market holidays are hidden on the time axis so candles sit next to each other
function breaks(D) {
  const have = new Set(D), out = [];
  const d = new Date(D[0] + 'T00:00:00Z'), end = new Date(D[D.length - 1] + 'T00:00:00Z');
  while (d <= end) { const w = d.getUTCDay(), s = d.toISOString().slice(0, 10); if (w > 0 && w < 6 && !have.has(s)) out.push(s); d.setUTCDate(d.getUTCDate() + 1); }
  return [{ bounds: ['sat', 'mon'] }, ...(out.length ? [{ values: out }] : [])];
}

function indicators(B) {
  const { o, h: H, l: L, c } = B;
  return {
    s20: T.sma(c, 20), s50: T.sma(c, 50), s200: T.sma(c, 200), e20: T.ema(c, 20), bb: T.bollinger(c, 20, 2),
    dcU: T.rollMax(H, 20, true), dcL: T.rollMin(L, 20, true), ch: T.chandelier(H, L, c, 22, 3),
    hi52: T.rollMax(H, 252), lo52: T.rollMin(L, 252), rsi: T.rsi(c, 14), macd: T.macd(c), st: T.stoch(H, L, c), adx: T.adx(H, L, c), atr: T.atr(H, L, c, 14),
    v20: B.v ? T.sma(B.v.map((x) => x ?? 0), 20) : null, o,
  };
}

// ------------------------------------------------------------------ chart
async function chart(root, c) {
  const S = getT();
  const syms = await symbols();
  const meta1 = syms.find((x) => x.id === S.s) || syms[0];
  let B;
  try { B = withLive(await bars(meta1.id), meta1.id); } catch (e) { root.append(read(`No price history for ${meta1.id}.`)); return; }
  const I = indicators(B);
  const n = B.c.length, N = { '6m': 126, '1y': 252, '2y': 504, '5y': 1260, all: 1e9 }[S.per] || 252;
  const a = Math.max(0, n - N), X = B.D.slice(a), cut = (x) => (x ? x.slice(a) : x);
  const ctl = h('div', { class: 'plab-goal tech-ctl' }, picker(syms, meta1.id, (id) => { setT({ s: id }); history.replaceState(null, '', location.hash.split('?')[0] + '?s=' + encodeURIComponent(id)); rerender(); }),
    seg({ label: 'Period', options: [['6m', '6M'], ['1y', '1Y'], ['2y', '2Y'], ['5y', '5Y'], ['all', 'All']], value: S.per, onChange: (v) => { setT({ per: v }); rerender(); } }),
    B.ohlc ? seg({ label: 'Style', options: [['candle', 'Candles'], ['line', 'Line']], value: S.style, onChange: (v) => { setT({ style: v }); rerender(); } }) : null);
  const OV = [['s20', 'SMA 20'], ['s50', 'SMA 50'], ['s200', 'SMA 200'], ['e20', 'EMA 20'], ['bb', 'Bollinger 20, 2'], ['dc', 'Donchian 20'], ['ch', 'Chandelier stop'], ['hl', '52-week high/low']];
  const PN = [['vol', 'Volume'], ['rsi', 'RSI 14'], ['macd', 'MACD'], ['stoch', 'Stochastic'], ['adx', 'ADX'], ['atr', 'ATR %']].filter(([k]) => k !== 'vol' || B.v);
  const tog = (key, list, k) => check({ label: list.find((x) => x[0] === k)[1], value: S[key].includes(k), onChange: (on) => { setT({ [key]: on ? [...S[key], k] : S[key].filter((x) => x !== k) }); rerender(); } });
  const opts = h('div', { class: 'tech-opts' }, h('span', { class: 'faint' }, 'On the price:'), ...OV.map(([k]) => tog('ov', OV, k)), h('span', { class: 'faint' }, 'Below:'), ...PN.map(([k]) => tog('panes', PN, k)));

  // traces
  const tr = [], shapes = [];
  const C = cut(B.c);
  if (B.ohlc && S.style === 'candle') tr.push({ type: 'candlestick', x: X, open: cut(B.o), high: cut(B.h), low: cut(B.l), close: C, name: meta1.id.replace('US:', ''), increasing: { line: { color: c.pos, width: 1 }, fillcolor: c.pos }, decreasing: { line: { color: c.neg, width: 1 }, fillcolor: c.neg }, showlegend: false, yaxis: 'y' });
  else tr.push(line(X, C, 'Close', c.text, { line: { width: 1.6, color: c.text }, showlegend: false }));
  const ovc = { s20: c.c[2], s50: c.c[0], s200: c.accent, e20: c.c[3] };
  for (const k of ['s20', 's50', 's200', 'e20']) if (S.ov.includes(k)) tr.push(thin(X, cut(I[k]), OV.find((x) => x[0] === k)[1], ovc[k]));
  if (S.ov.includes('bb')) {
    tr.push(thin(X, cut(I.bb.up), 'Upper band', withAlpha(c.c[1], 0.8), { line: { width: 1, dash: 'dot', color: c.c[1] } }));
    tr.push(thin(X, cut(I.bb.lo), 'Lower band', withAlpha(c.c[1], 0.8), { line: { width: 1, dash: 'dot', color: c.c[1] }, fill: 'tonexty', fillcolor: withAlpha(c.c[1], 0.06) }));
  }
  if (S.ov.includes('dc')) { tr.push(thin(X, cut(I.dcU), '20-day high', c.c[4], { line: { width: 1, shape: 'hv', color: c.c[4] } })); tr.push(thin(X, cut(I.dcL), '20-day low', c.c[4], { line: { width: 1, shape: 'hv', color: c.c[4] }, showlegend: false })); }
  if (S.ov.includes('ch')) tr.push(thin(X, cut(I.ch), 'Chandelier stop', c.neg, { line: { width: 1.2, dash: 'dash', color: c.neg } }));
  if (S.ov.includes('hl')) { tr.push(thin(X, cut(I.hi52), '52-week high', c.muted, { line: { width: 1, dash: 'dot', color: c.muted } })); tr.push(thin(X, cut(I.lo52), '52-week low', c.muted, { line: { width: 1, dash: 'dot', color: c.muted }, showlegend: false })); }
  // golden and death crosses inside the window
  const gx = [], gy = [], gs = [], gt = [];
  for (let i = Math.max(a, 1); i < n; i++) {
    if (T.crossUp(I.s50, I.s200, i)) { gx.push(B.D[i]); gy.push(B.c[i]); gs.push('triangle-up'); gt.push('Golden cross: 50-day average above 200-day'); }
    if (T.crossDown(I.s50, I.s200, i)) { gx.push(B.D[i]); gy.push(B.c[i]); gs.push('triangle-down'); gt.push('Death cross: 50-day average below 200-day'); }
  }
  if (gx.length) tr.push({ type: 'scatter', mode: 'markers', x: gx, y: gy, text: gt, hovertemplate: '%{x}<br>%{text}<extra></extra>', name: '50/200 crosses', marker: { size: 12, symbol: gs, color: gs.map((s) => (s === 'triangle-up' ? c.pos : c.neg)), line: { width: 1.5, color: c.panel } } });

  const panes = PN.filter(([k]) => S.panes.includes(k)).map(([k]) => k);
  const gap = 0.03, pH = panes.length ? Math.min(0.17, 0.45 / panes.length) : 0;
  const priceLo = panes.length ? panes.length * (pH + gap) : 0;
  const lay = { yaxis: { domain: [priceLo, 1], title: { text: isUS(meta1.id) ? '$' : 'Rs' }, type: S.per === 'all' ? 'log' : 'linear' }, xaxis: { rangebreaks: breaks(X), rangeslider: { visible: false }, anchor: panes.length ? 'y' + (panes.length + 1) : 'y' }, hovermode: 'x unified', legend: { orientation: 'h', y: 1.06 }, margin: { t: 26 } };
  const ref = (y, ax, col = c.muted) => shapes.push({ type: 'line', xref: 'paper', x0: 0, x1: 1, yref: ax, y0: y, y1: y, line: { color: col, width: 1, dash: 'dot' } });
  panes.forEach((k, j) => {
    const ax = 'y' + (j + 2), top = priceLo - j * (pH + gap) - gap, dom = [Math.max(0, top - pH), top];
    lay['yaxis' + (j + 2)] = { domain: dom, anchor: 'x', title: { text: { vol: 'Vol', rsi: 'RSI', macd: 'MACD', stoch: 'Stoch', adx: 'ADX', atr: 'ATR %' }[k], font: { size: 10 } }, tickfont: { size: 9.5 } };
    const o = { yaxis: ax, showlegend: false };
    if (k === 'vol') tr.push(barT(X, cut(B.v), 'Volume', cut(B.c).map((v, i) => (i && v < C[i - 1] ? withAlpha(c.neg, 0.6) : withAlpha(c.pos, 0.6))), o));
    if (k === 'rsi') { tr.push(thin(X, cut(I.rsi), 'RSI 14', c.c[3], o)); ref(70, ax); ref(30, ax); lay['yaxis' + (j + 2)].range = [0, 100]; }
    if (k === 'macd') { tr.push(barT(X, cut(I.macd.hist), 'Histogram', cut(I.macd.hist).map((v) => (v >= 0 ? withAlpha(c.pos, 0.55) : withAlpha(c.neg, 0.55))), o)); tr.push(thin(X, cut(I.macd.macd), 'MACD', c.c[0], o)); tr.push(thin(X, cut(I.macd.signal), 'Signal', c.accent, o)); }
    if (k === 'stoch') { tr.push(thin(X, cut(I.st.k), '%K', c.c[0], o)); tr.push(thin(X, cut(I.st.d), '%D', c.accent, o)); ref(80, ax); ref(20, ax); lay['yaxis' + (j + 2)].range = [0, 100]; }
    if (k === 'adx') { tr.push(thin(X, cut(I.adx.adx), 'ADX', c.text2, { ...o, line: { width: 1.6, color: c.text2 } })); tr.push(thin(X, cut(I.adx.pdi), '+DI', c.pos, o)); tr.push(thin(X, cut(I.adx.mdi), '−DI', c.neg, o)); ref(25, ax); }
    if (k === 'atr') tr.push(thin(X, cut(I.atr).map((v, i) => (v == null ? null : (100 * v) / C[i])), 'ATR %', c.c[2], o));
  });
  lay.shapes = shapes;

  const pC = panel({ title: `${meta1.name} (${meta1.id.replace('US:', '')})`, sub: `${B.live ? `delayed price at ${B.live.label} on ${B.D[n - 1]}` : `close of ${B.D[n - 1]}`} · ${money(meta1.id, B.c[n - 1])}`, span: 12,
    actions: [h('a', { class: 'btn sm', href: `#/tech/test?s=${encodeURIComponent(meta1.id)}` }, 'Test a rule on it'), h('a', { class: 'btn sm', href: `#/paper/trade?m=${isUS(meta1.id) ? 'us' : 'in'}&s=${encodeURIComponent(meta1.id.replace('US:', ''))}` }, 'Paper-trade it')] });
  const cBox = chartBox(); cBox.style.height = 430 + 120 * panes.length + 'px'; pC.body.append(opts, cBox);
  const pR = panel({ title: 'Readings on the last price', sub: 'What each indicator shows, in plain words', span: 7, flush: true, cls: 'wrapcells' });
  pR.body.append(table({ columns: [{ key: 'k', label: 'Indicator' }, { key: 'v', label: 'Value', num: true }, { key: 't', label: 'What it shows', cls: (v, r) => r.tone || '' }], rows: readings(B, I, meta1.id), maxHeight: 0 }));
  const pS = panel({ title: 'What each rule says now', sub: 'Default settings, decided on the last close', span: 5, flush: true });
  pS.body.append(ruleNow(B, meta1.id), h('div', { class: 'read', style: { margin: '10px 14px' } }, h('p', { html: 'Each rule is tested on this symbol over the last five years with charges. A rule that lost to buy-and-hold here deserves little weight. <a href="#/tech/learn">How to read this</a>. Rule outputs are mechanical, not advice.' })));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), pC.el, pR.el, pS.el));
  draw(cBox, tr, lay);
}

function readings(B, I, id) {
  const n = B.c.length - 1, x = B.c[n], L = (a) => a[n];
  const out = [];
  const s50 = L(I.s50), s200 = L(I.s200);
  const up = x > s50 && s50 > s200, dn = x < s50 && s50 < s200;
  out.push({ k: 'Trend', v: up ? 'Up' : dn ? 'Down' : 'Mixed', t: `Close ${money(id, x)} is ${x > s50 ? 'above' : 'below'} its 50-day average (${money(id, s50)}) and ${x > s200 ? 'above' : 'below'} its 200-day average (${money(id, s200)}).`, tone: up ? 'pos' : dn ? 'neg' : '' });
  const gc = T.lastCross(I.s50, I.s200, 200);
  if (gc) out.push({ k: '50/200 cross', v: B.D[gc.i], t: gc.up ? 'The 50-day average crossed above the 200-day (a golden cross).' : 'The 50-day average crossed below the 200-day (a death cross).', tone: gc.up ? 'pos' : 'neg' });
  const r = L(I.rsi);
  out.push({ k: 'RSI (14)', v: fmt(r, 1), t: r > 70 ? 'Above 70, the overbought zone: strong recent gains. In a strong trend RSI can stay high for weeks.' : r < 30 ? 'Below 30, the oversold zone: heavy recent losses. Falling stocks can stay oversold.' : r >= 50 ? 'Between 50 and 70: gains have outweighed losses over the last 14 days.' : 'Between 30 and 50: losses have outweighed gains over the last 14 days.', tone: r > 70 || r < 30 ? 'warn' : r >= 50 ? 'pos' : 'neg' });
  const mc = T.lastCross(I.macd.macd, I.macd.signal, 0), mh = L(I.macd.hist);
  out.push({ k: 'MACD (12, 26, 9)', v: fmt(mh, 2), t: `MACD is ${mh >= 0 ? 'above' : 'below'} its signal line${mc ? ` since ${B.D[mc.i]}` : ''}: short-term momentum is ${mh >= 0 ? 'stronger' : 'weaker'} than its recent average.`, tone: mh >= 0 ? 'pos' : 'neg' });
  const pb = L(I.bb.pctB), w = I.bb.width.slice(-252).filter((v) => v != null), wp = w.filter((v) => v < L(I.bb.width)).length / w.length;
  out.push({ k: 'Bollinger %B', v: fmt(pb, 2), t: `${pb > 1 ? 'Close is above the upper band.' : pb < 0 ? 'Close is below the lower band.' : pb > 0.8 ? 'Close is near the upper band.' : pb < 0.2 ? 'Close is near the lower band.' : 'Close is inside the bands.'} Band width is wider than on ${Math.round(wp * 100)}% of days in the past year${wp <= 0.1 ? ', a squeeze: a big move may follow, in either direction' : ''}.` });
  const ad = L(I.adx.adx), pdi = L(I.adx.pdi), mdi = L(I.adx.mdi);
  out.push({ k: 'ADX (14)', v: fmt(ad, 1), t: ad >= 25 ? `Above 25: a trending market. +DI ${pdi > mdi ? 'above' : 'below'} −DI, so the trend is ${pdi > mdi ? 'up' : 'down'}.` : ad < 20 ? 'Below 20: no clear trend; range-trading rules suit this better than trend rules.' : 'Between 20 and 25: a weak trend.', tone: ad >= 25 ? (pdi > mdi ? 'pos' : 'neg') : '' });
  const at = L(I.atr);
  if (B.ohlc) out.push({ k: 'ATR (14)', v: money(id, at), t: `A typical day's range is ${pct(at / x, 1)} of the price. Stops closer than one ATR are often hit by noise.` });
  const ch = L(I.ch);
  if (B.ohlc) out.push({ k: 'Chandelier stop', v: money(id, ch), t: `Three ATRs below the 22-day high. ${x < ch ? 'The close is below it: by this rule the uptrend has ended.' : `The close is ${pct(x / ch - 1, 1)} above it.`}`, tone: x < ch ? 'neg' : '' });
  const hi = L(I.hi52), lo = L(I.lo52);
  if (hi != null) out.push({ k: '52-week range', v: `${pct(x / hi - 1, 1)}`, t: `${pct(1 - x / hi, 1)} below the 52-week high (${money(id, hi)}) and ${pct(x / lo - 1, 1)} above the low (${money(id, lo)}).` });
  if (B.v && I.v20 && B.v[n]) { const vr = B.v[n] / I.v20[n - 1]; out.push({ k: 'Volume', v: fmt(vr, 2) + '×', t: `Volume was ${fmt(vr, 2)} times its 20-day average${vr >= 2 ? ': unusually heavy trading, often around news' : ''}.` }); }
  const conds = [x > L(I.s20), x > s50, x > s200, s50 > s200, mh > 0, r > 50, pdi > mdi, B.c[n] / B.c[Math.max(0, n - 126)] - 1 > 0];
  const k = conds.filter(Boolean).length;
  out.push({ k: 'Tally', v: `${k} of 8`, t: 'Price above its 20, 50 and 200-day averages; 50 above 200; MACD above signal; RSI above 50; +DI above −DI; six-month return positive.', tone: k >= 6 ? 'pos' : k <= 2 ? 'neg' : '' });
  return out;
}

function ruleNow(B, id) {
  const n = B.c.length, start = Math.max(260, n - 1260);
  const rows = Object.entries(T.RULES).map(([k, R]) => {
    const p = Object.fromEntries(R.params.map(([pk, , d]) => [pk, d]));
    const sig = R.make(B, p);
    const bt = T.backtest(B, sig, { start, cost: isUS(id) ? 0.0005 : 0.0017, cash: isUS(id) ? 0 : 0.065 });
    const inv = bt.pos[n - 1] === 1;
    const say = bt.next === 'buy' ? 'Buy at next close' : bt.next === 'sell' ? `Sell at next close (${bt.nextWhy === 'rule' ? 'rule' : bt.nextWhy})` : inv ? 'Stay invested' : 'Stay out';
    return { k, name: R.short, say, tone: bt.next === 'buy' || (inv && !bt.next) ? 'pos' : bt.next === 'sell' ? 'neg' : '', sh: bt.stats.sharpe, bh: bt.bhStats.sharpe, cagr: bt.stats.cagr };
  });
  return table({ columns: [{ key: 'name', label: 'Rule' }, { key: 'say', label: 'Says', cls: (v, r) => r.tone }, { key: 'cagr', label: '5y a year', num: true, fmt: (v) => pct(v) },
    { key: 'sh', label: 'Sharpe vs hold', num: true, fmt: (v, r) => `${fmt(v, 2)} / ${fmt(r.bh, 2)}`, cls: (v, r) => (v > r.bh ? 'pos' : 'neg') }], rows, maxHeight: 0, onRowClick: (r) => { setT({ rule: r.k, p: {} }); location.hash = `#/tech/test?s=${encodeURIComponent(id)}`; } });
}

// ------------------------------------------------------------------ scanner
export const SETUPS = { gc: 'Golden cross (10 days)', dc: 'Death cross (10 days)', macd_up: 'MACD crossed up (3 days)', macd_dn: 'MACD crossed down (3 days)', rsi_os: 'RSI below 30', rsi_ob: 'RSI above 70', hi52: 'New 52-week high (5 days)', lo52: 'New 52-week low (5 days)', squeeze: 'Bollinger squeeze', vol: 'Volume 2× average', brk: 'Above 20-day high', brkdn: 'Below 20-day low' };
async function scan(root, c) {
  const S = getT();
  let D;
  try { D = await load('insights/ta_scan'); } catch (e) { root.append(read('The scanner data has not been built yet. It is made each weekday evening.')); return; }
  const B = D.breadth;
  const k = kpis([
    { l: 'Above 200-day average', v: pct(B.a200 / 100, 0), d: `of ${B.n} NIFTY 100 stocks`, tone: B.a200 >= 50 ? 'pos' : 'neg' },
    { l: 'Above 50-day average', v: pct(B.a50 / 100, 0), d: 'shorter-term breadth', tone: B.a50 >= 50 ? 'pos' : 'neg' },
    { l: 'Rose / fell', v: `${B.adv} / ${B.dec}`, d: `on ${B.date}` },
    { l: 'New 52-week highs / lows', v: `${B.hi52} / ${B.lo52}`, d: 'in the last 5 days' },
    { l: 'Up / down trends', v: `${B.up} / ${B.down}`, d: `median RSI ${fmt(B.rsi_med, 0)}` },
  ]);
  const pB = panel({ title: 'Market breadth', sub: 'Share of NIFTY 100 stocks above their averages', span: 12 }), cB = chartBox(); pB.body.append(cB);
  const opts = [['all', 'All'], ['up', 'Up trend'], ['down', 'Down trend'], ...Object.entries(SETUPS)];
  const fSel = select({ label: 'Show', options: opts, value: S.filt, onChange: (v) => { setT({ filt: v }); rerender(); } });
  const gSel = seg({ label: 'Group', options: [['NIFTY 100', 'NIFTY 100'], ['NIFTY 500', 'Rest of NIFTY 500'], ['ETF', 'ETFs'], ['other', 'Indices and gold']], value: S.grp, onChange: (v) => { setT({ grp: v }); rerender(); } });
  let rows = D.rows.filter((r) => (S.grp === 'other' ? !['NIFTY 100', 'NIFTY 500', 'ETF'].includes(r.g) : r.g === S.grp));
  rows = rows.filter((r) => S.filt === 'all' || (S.filt === 'up' && r.trend === 'up') || (S.filt === 'down' && r.trend === 'down') || r.setups.includes(S.filt));
  const pT = panel({ cls: 'wrapcells', title: `${rows.length} ${rows.length === 1 ? 'match' : 'matches'}`, sub: `Close of ${D.date} · click a row for its chart`, span: 12, flush: true,
    actions: [button('Download (CSV)', () => downloadCSV('finzoid-scan.csv', rows.map(({ spark, setups, ...r }) => ({ ...r, setups: setups.join(' ') }))), 'sm')] });
  pT.body.append(table({ columns: [
    { key: 't', label: 'Symbol', fmt: (v, r) => h('span', { title: r.n }, v + (r.d !== D.date ? ' *' : '')) }, { key: 'c', label: 'Close', num: true, fmt: (v) => fmt(v, 2) },
    { key: 'ch1', label: 'Day', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '') },
    { key: 'trend', label: 'Trend', cls: (v) => (v === 'up' ? 'pos' : v === 'down' ? 'neg' : '') },
    { key: 'tally', label: 'Tally', num: true, fmt: (v) => `${v}/8` }, { key: 'rsi', label: 'RSI', num: true, fmt: (v) => fmt(v, 0), cls: (v) => (v > 70 || v < 30 ? 'warn' : '') },
    { key: 'd200', label: 'vs 200-day', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v > 0 ? 'pos' : 'neg') }, { key: 'h52', label: 'From 52w high', num: true, fmt: (v) => spct(v, 1) },
    { key: 'r6m', label: '6 months', num: true, fmt: (v) => spct(v, 1) }, { key: 'adx', label: 'ADX', num: true, fmt: (v) => fmt(v, 0) },
    { key: 'vr', label: 'Volume ×', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 1)) },
    { key: 'setups', label: 'Setups', nosort: true, fmt: (v) => v.map((x) => SETUPS[x]).join(', ') || '–' }],
    rows, maxHeight: 640, initialSort: ['tally', -1], onRowClick: (r) => { setT({ s: r.t }); location.hash = `#/tech/chart?s=${encodeURIComponent(r.t)}`; } }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pB.el, h('div', { class: 's12 plab-goal' }, gSel, fSel), pT.el, h('div', { class: 's12' }, read(
    'A setup is a pattern on the chart, not a forecast. The tester shows how such rules did on each stock after charges, and the guide covers the evidence. Prices are adjusted for splits, bonuses and dividends. A star marks a stock whose last price is older than the date shown.',
    D.note))));
  draw(cB, [line(B.hist.d, B.hist.a200, 'Above 200-day average', c.accent), line(B.hist.d, B.hist.a50, 'Above 50-day average', c.c[0], { line: { width: 1.2, color: c.c[0] } })],
    { yaxis: { range: [0, 100], title: { text: '% of stocks' } }, shapes: [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 50, y1: 50, line: { color: c.muted, width: 1, dash: 'dot' } }], hovermode: 'x unified' });
}

// ------------------------------------------------------------------ strategy tester
let allCache = { key: null, rows: null };
async function test(root, c) {
  const S = getT();
  const syms = await symbols();
  const m1 = syms.find((x) => x.id === S.s) || syms[0];
  const R = T.RULES[S.rule] || T.RULES.ma;
  const p = { ...Object.fromEntries(R.params.map(([k, , d]) => [k, d])), ...(S.p[S.rule] || {}) };
  const us = isUS(m1.id), cost = S.cost ?? (us ? 0.05 : 0.17), cash = S.cash ?? (us ? 0 : 6.5);
  const setP = (k, v) => { setT({ p: { ...S.p, [S.rule]: { ...p, [k]: v } } }); rerender(); };
  const years = []; for (let y = 2016; y <= 2025; y++) years.push([String(y), String(y)]);
  const ctl = h('div', { class: 'plab-goal tech-ctl' }, picker(syms, m1.id, (id) => { setT({ s: id }); history.replaceState(null, '', location.hash.split('?')[0] + '?s=' + encodeURIComponent(id)); rerender(); }),
    select({ label: 'Rule', options: Object.entries(T.RULES).map(([k, r]) => [k, r.name]), value: S.rule in T.RULES ? S.rule : 'ma', onChange: (v) => { setT({ rule: v }); rerender(); } }),
    ...R.params.map(([k, lab, , lo, hi]) => numInput({ label: lab, value: p[k], step: k === 'k' ? 0.5 : 1, onChange: (v) => setP(k, Math.min(hi, Math.max(lo, v))) })),
    select({ label: 'Test from', options: years, value: S.from, onChange: (v) => { setT({ from: v }); rerender(); } }));
  const ctl2 = h('div', { class: 'plab-goal tech-ctl' },
    numInput({ label: 'Stop-loss below entry', value: S.stop * 100, suffix: '% (0 = off)', onChange: (v) => { setT({ stop: Math.max(0, Math.min(50, v)) / 100 }); rerender(); } }),
    numInput({ label: 'Trailing stop', value: S.trail, step: 0.5, suffix: 'ATRs (0 = off)', onChange: (v) => { setT({ trail: Math.max(0, Math.min(10, v)) }); rerender(); } }),
    numInput({ label: 'Take profit above entry', value: S.take * 100, suffix: '% (0 = off)', onChange: (v) => { setT({ take: Math.max(0, Math.min(500, v)) / 100 }); rerender(); } }),
    numInput({ label: 'Charges per trade side', value: cost, step: 0.01, suffix: '%', onChange: (v) => { setT({ cost: Math.max(0, Math.min(2, v)) }); rerender(); } }),
    numInput({ label: 'Cash earns', value: cash, step: 0.5, suffix: '% a year', onChange: (v) => { setT({ cash: Math.max(0, Math.min(15, v)) }); rerender(); } }));
  let B;
  try { B = await bars(m1.id); } catch (e) { root.append(read(`No price history for ${m1.id}.`)); return; }
  const f0 = B.D.findIndex((d) => d >= S.from + '-01-01');
  const start = Math.max(f0 < 0 ? 1 : f0, Math.min(260, B.D.length - 120)); // keep a year of history for the indicators to warm up
  const o = { start, from: S.from + '-01-01', cost: cost / 100, cash: cash / 100, stop: S.stop, trail: S.trail, take: S.take };
  const sig = R.make(B, p);
  const bt = T.backtest(B, sig, o);
  const ts = T.tradeStats(bt.trades);
  const k = kpis([
    { l: 'Rule, a year', v: pct(bt.stats.cagr), d: `buy and hold ${pct(bt.bhStats.cagr)}`, tone: bt.stats.cagr >= bt.bhStats.cagr ? 'pos' : 'neg' },
    { l: 'Sharpe ratio', v: fmt(bt.stats.sharpe, 2), d: `buy and hold ${fmt(bt.bhStats.sharpe, 2)}`, tone: bt.stats.sharpe >= bt.bhStats.sharpe ? 'pos' : 'neg' },
    { l: 'Worst fall', v: pct(bt.stats.mdd), d: `buy and hold ${pct(bt.bhStats.mdd)}`, tone: bt.stats.mdd >= bt.bhStats.mdd ? 'pos' : 'neg' },
    { l: 'Trades', v: String(ts.n), d: ts.n ? `${pct(ts.win, 0)} won · held ${fmt(ts.days, 0)} days on average` : 'none closed' },
    { l: 'Time invested', v: pct(bt.exposure, 0), d: `charges ${pct(bt.costs, 1)} of capital in all` },
  ]);
  const say = bt.next === 'buy' ? 'buy at the next close' : bt.next === 'sell' ? `sell at the next close (${bt.nextWhy})` : bt.pos[B.c.length - 1] ? 'stay invested' : 'stay out';
  const pE = panel({ title: 'Growth of Rs 100', sub: `${B.D[start]} to ${B.D[B.D.length - 1]} · on the last close the rule says: ${say}`, span: 12 }), cE = chartBox(); pE.body.append(cE);
  const pP = panel({ title: 'Price with the rule\'s trades', span: 12 }), cP = chartBox('tall'); pP.body.append(cP);
  const tradeRows = [...bt.trades, ...(bt.open ? [{ ...bt.open, out: 'open', pout: B.c[B.c.length - 1], why: 'still open' }] : [])].reverse();
  const pT = panel({ title: 'Trades', sub: ts.n ? `profit factor ${fmt(ts.pf, 2)} · average win ${spct(ts.avgWin, 1)}, average loss ${spct(ts.avgLoss, 1)}` : '', span: 6, flush: true,
    actions: tradeRows.length ? [button('Download (CSV)', () => downloadCSV(`finzoid-${m1.id}-${S.rule}-trades.csv`, tradeRows), 'sm')] : [] });
  pT.body.append(tradeRows.length ? table({ columns: [{ key: 'in', label: 'Bought' }, { key: 'out', label: 'Sold' }, { key: 'ret', label: 'Return', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v > 0 ? 'pos' : 'neg') }, { key: 'days', label: 'Days', num: true }, { key: 'why', label: 'Exit' }], rows: tradeRows, maxHeight: 360 }) : read('No trades in this window.'));
  const pG = panel({ title: 'Is the setting lucky?', sub: 'Sharpe ratio for nearby settings on the same data', span: 6 }), cG = chartBox(); pG.body.append(cG);
  const pA = panel({ title: 'Same rule on every NIFTY 100 stock', span: 12 });
  const aBody = h('div');
  const aKey = JSON.stringify([S.rule, p, o]);
  const runAll = button('Run on all NIFTY 100 stocks (downloads about 13 MB)', async () => { runAll.disabled = true; await testAll(aBody, R, p, o, aKey, c, (t) => { runAll.textContent = t; }); runAll.remove(); }, 'sm primary');
  pA.body.append(read('One stock can flatter any rule. Running the same rule and settings on all NIFTY 100 stocks shows whether it helps in general.'), allCache.key === aKey ? aBody : h('div', {}, runAll, aBody));
  if (allCache.key === aKey) showAll(aBody, allCache.rows, c);
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, ctl2), h('div', { class: 's12' }, read(`<b>${R.name}.</b> ${R.text(p)} A decision on one close is carried out at the next close. Charges of ${fmt(cost, 2)}% are paid on each buy and each sell; idle cash earns ${fmt(cash, 1)}% a year.`)),
    h('div', { class: 's12' }, k), pE.el, pP.el, pT.el, pG.el, pA.el, h('div', { class: 's12' }, read(
      'Past results on one stock are a weak guide. A rule tuned to fit the past usually does worse afterwards, which is why the grid and the NIFTY 100 test are shown. The NIFTY 100 list is today\'s, so it leaves out companies that dropped out (survivorship bias); that flatters buy-and-hold more than most rules. Taxes are not included: frequent trading turns long-term gains into short-term ones, taxed at 20% instead of 12.5%.'))));
  const D = B.D.slice(start - 1), eq = bt.eq.slice(start - 1).map((v) => v * 100), bh = bt.bh.slice(start - 1).map((v) => v * 100);
  draw(cE, [line(D, bh, 'Buy and hold', c.muted, { line: { width: 1.4, color: c.muted } }), line(D, eq, R.short, c.accent)], { yaxis: { type: 'log', title: { text: 'Rs (log scale)' } }, hovermode: 'x unified' });
  const pt = [line(D, B.c.slice(start - 1), 'Close', c.text, { line: { width: 1.3, color: c.text } })];
  const lc = [c.c[0], c.c[1], c.c[2]];
  (sig.lines || []).forEach(([nm, arr], j) => pt.push(thin(D, arr.slice(start - 1), nm, lc[j % 3], { line: { width: 1, dash: 'dot', color: lc[j % 3] } })));
  const all = [...bt.trades, ...(bt.open ? [bt.open] : [])];
  const ix = new Map(B.D.map((d, i) => [d, i]));
  pt.push({ type: 'scatter', mode: 'markers', name: 'Buy', x: all.map((t) => t.in), y: all.map((t) => B.c[ix.get(t.in)]), marker: { symbol: 'triangle-up', size: 10, color: c.pos, line: { width: 1, color: c.panel } } });
  pt.push({ type: 'scatter', mode: 'markers', name: 'Sell', x: bt.trades.map((t) => t.out), y: bt.trades.map((t) => B.c[ix.get(t.out)]), text: bt.trades.map((t) => t.why), hovertemplate: '%{x}: sell (%{text})<extra></extra>', marker: { symbol: 'triangle-down', size: 10, color: c.neg, line: { width: 1, color: c.panel } } });
  draw(cP, pt, { yaxis: { title: { text: isUS(m1.id) ? '$' : 'Rs' } }, hovermode: 'closest' });
  // parameter grid
  const G = R.grid;
  if (G && G.b) {
    const [ka, va] = G.a, [kb, vb] = G.b;
    const z = vb.map((b) => va.map((a2) => { if (G.valid && !G.valid(a2, b)) return null; const q = { ...p, [ka]: a2, [kb]: b }; return T.backtest(B, R.make(B, q), o).stats.sharpe; }));
    const lab = (k2) => R.params.find((x) => x[0] === k2)[1];
    draw(cG, [{ type: 'heatmap', x: va.map(String), y: vb.map(String), z, colorscale: [[0, c.neg], [0.5, c.panel2], [1, c.pos]], zmid: bt.bhStats.sharpe, hovertemplate: `${lab(ka)} %{x}, ${lab(kb)} %{y}: Sharpe %{z:.2f}<extra></extra>`, colorbar: { thickness: 10, title: { text: 'Sharpe', side: 'right' } } },
      { type: 'scatter', mode: 'markers', x: [String(p[ka])], y: [String(p[kb])], marker: { symbol: 'circle-open', size: 16, color: c.text, line: { width: 2 } }, name: 'Your setting', hoverinfo: 'skip' }],
      { xaxis: { title: { text: lab(ka) }, type: 'category' }, yaxis: { title: { text: lab(kb) }, type: 'category' }, showlegend: false, margin: { l: 70 } });
    pG.body.append(h('div', { class: 'faint', style: { fontSize: '12px', marginTop: '6px' } }, `Colour is centred on buy-and-hold's Sharpe (${fmt(bt.bhStats.sharpe, 2)}): green cells beat it, red cells lose to it. Your setting is circled if it is on the grid.`));
  } else if (G) {
    const [ka, va] = G.a;
    const y = va.map((a2) => T.backtest(B, R.make(B, { ...p, [ka]: a2 }), o).stats.sharpe);
    draw(cG, [barT(va.map(String), y, 'Sharpe', va.map((a2) => (a2 === p[ka] ? c.accent : c.c[0]))), { type: 'scatter', mode: 'lines', x: va.map(String), y: va.map(() => bt.bhStats.sharpe), name: 'Buy and hold', line: { color: c.muted, dash: 'dot', width: 1.4 } }],
      { xaxis: { title: { text: R.params.find((x) => x[0] === ka)[1] }, type: 'category' }, yaxis: { title: { text: 'Sharpe ratio' } }, legend: { orientation: 'h', y: -0.25 } });
  }
}

async function testAll(el, R, p, o, key, c, progress) {
  const u = await load('portal/universe');
  const ids = u.series.filter((x) => x.g === 'NIFTY 100').map((x) => x.t);
  const rows = [];
  let done = 0;
  const work = async (id) => {
    try {
      const B = await bars(id);
      const f = B.D.findIndex((d) => d >= o.from);
      const start = f < 0 ? -1 : Math.max(f, 260); // at least a year of history before the test starts
      if (start > 0 && B.D.length - start >= 120) {
        const bt = T.backtest(B, R.make(B, p), { ...o, start });
        rows.push({ t: id, cagr: bt.stats.cagr, bh: bt.bhStats.cagr, sh: bt.stats.sharpe, bsh: bt.bhStats.sharpe, mdd: bt.stats.mdd, bmdd: bt.bhStats.mdd, yrs: bt.stats.years });
      }
    } catch (e) { /* skip */ }
    done++; progress(`Testing… ${done} of ${ids.length}`);
  };
  for (let i = 0; i < ids.length; i += 6) await Promise.all(ids.slice(i, i + 6).map(work));
  allCache = { key, rows };
  showAll(el, rows, c);
}

function showAll(el, rows, c) {
  el.innerHTML = '';
  const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const bS = rows.filter((r) => r.sh > r.bsh).length, bC = rows.filter((r) => r.cagr > r.bh).length, bD = rows.filter((r) => r.mdd > r.bmdd).length;
  el.append(kpis([
    { l: 'Higher Sharpe than holding', v: `${bS} of ${rows.length}`, d: pct(bS / rows.length, 0) + ' of stocks', tone: bS > rows.length / 2 ? 'pos' : 'neg' },
    { l: 'Higher return than holding', v: `${bC} of ${rows.length}`, d: 'median gap ' + spct(med(rows.map((r) => r.cagr - r.bh)), 1) + ' a year' },
    { l: 'Smaller worst fall', v: `${bD} of ${rows.length}`, d: 'median gap ' + spct(med(rows.map((r) => r.mdd - r.bmdd)), 1) },
  ]));
  const box = chartBox(); el.append(box);
  const diff = rows.map((r) => r.sh - r.bsh);
  draw(box, [{ type: 'histogram', x: diff, nbinsx: 30, marker: { color: diff.length ? c.c[0] : c.muted }, name: 'Stocks' }], { xaxis: { title: { text: 'Rule Sharpe minus buy-and-hold Sharpe (right of 0: the rule did better)' } }, yaxis: { title: { text: 'Stocks' } }, shapes: [{ type: 'line', x0: 0, x1: 0, yref: 'paper', y0: 0, y1: 1, line: { color: c.text2, width: 1.4 } }], showlegend: false });
  el.append(table({ columns: [{ key: 't', label: 'Stock' }, { key: 'cagr', label: 'Rule a year', num: true, fmt: (v) => pct(v) }, { key: 'bh', label: 'Hold a year', num: true, fmt: (v) => pct(v) }, { key: 'sh', label: 'Rule Sharpe', num: true, fmt: (v) => fmt(v, 2), cls: (v, r) => (v > r.bsh ? 'pos' : 'neg') }, { key: 'bsh', label: 'Hold Sharpe', num: true, fmt: (v) => fmt(v, 2) }, { key: 'mdd', label: 'Rule worst fall', num: true, fmt: (v) => pct(v) }, { key: 'bmdd', label: 'Hold worst fall', num: true, fmt: (v) => pct(v) }], rows, maxHeight: 360, initialSort: ['sh', -1] }));
}

// ------------------------------------------------------------------ guide
async function learn(root) {
  const IND = [
    ['Moving averages (SMA, EMA)', 'The average close over the last n days. A simple average (SMA) weights each day equally; an exponential one (EMA) weights recent days more, with weight 2/(n+1) on today.', 'Price above a rising 200-day average is the most common definition of an uptrend. A 50-day average crossing above the 200-day is called a golden cross; crossing below, a death cross.', 'They lag: by the time a cross happens, much of the move is over. In sideways markets they cross back and forth and each false signal costs charges.'],
    ['RSI (relative strength index, Wilder 1978)', 'RSI = 100 − 100 / (1 + average gain ÷ average loss) over 14 days, with Wilder\'s smoothing (each day the average keeps 13/14 of yesterday\'s value).', 'Above 70 is called overbought, below 30 oversold. Short RSIs (2 to 5 days) are used for buy-the-dip rules inside uptrends.', 'In strong trends RSI stays overbought or oversold for weeks, so selling at 70 can mean leaving a winner early.'],
    ['MACD (Appel)', 'MACD = 12-day EMA − 26-day EMA. Its signal line is a 9-day EMA of MACD, and the histogram is the gap between the two.', 'MACD crossing above its signal means short-term momentum is rising faster than its recent average.', 'It is two moving averages in another form, so it lags in the same way and whipsaws in flat markets.'],
    ['Bollinger bands (Bollinger)', 'A 20-day average plus and minus two standard deviations of the close. %B shows where the close sits: 0 at the lower band, 1 at the upper.', 'Touching a band is read two opposite ways: as stretched (expect a return to the middle) or as a breakout (expect more). Very narrow bands, a squeeze, often come before a large move.', 'A squeeze says a big move may come, not which way. Which reading works depends on the stock and the period.'],
    ['ATR and the chandelier exit (Wilder; LeBeau)', 'True range is the largest of high − low, |high − previous close| and |low − previous close|. ATR is its 14-day Wilder average. The chandelier exit is the 22-day high minus three ATRs.', 'ATR sets stop distances that fit each stock\'s normal noise. A close below the chandelier stop ends an uptrend under that rule.', 'Gaps can jump past any stop; the loss is then larger than planned.'],
    ['ADX and +DI / −DI (Wilder 1978)', '+DI and −DI measure how much of the daily range is new highs versus new lows. ADX is the smoothed gap between them, from 0 to 100.', 'ADX above 25 suggests a trending market, where trend rules tend to work better; below 20 suggests a range.', 'ADX says nothing about direction by itself and reacts slowly.'],
    ['Stochastic oscillator (Lane)', '%K = (close − lowest low of 14 days) ÷ (highest high − lowest low) × 100; %D is its 3-day average.', 'Above 80 and below 20 are the usual extremes; %K crossing %D is used as a short-term signal.', 'Very noisy on daily data.'],
    ['Donchian channel (Donchian)', 'The highest high and lowest low of the previous n days.', 'A close above the 20-day high is the classic breakout entry of trend-following traders; a close below the 10-day low is the exit.', 'Many breakouts fail; the rule relies on a few large trends to pay for many small losses.'],
  ];
  const pI = panel({ title: 'The indicators', span: 12, flush: true });
  pI.body.append(table({ columns: [{ key: 0, label: 'Indicator' }, { key: 1, label: 'How it is computed' }, { key: 2, label: 'How traders read it' }, { key: 3, label: 'Weak points' }], rows: IND.map((r) => ({ ...r })), maxHeight: 0 }));
  const pE = panel({ title: 'What the research says', span: 12 });
  pE.body.append(read(
    '<b>Early evidence for simple rules.</b> Brock, Lakonishok and LeBaron (1992, <i>Journal of Finance</i>) tested moving-average and trading-range breakout rules on the Dow Jones index from 1897 to 1986 and found that buy signals were followed by higher returns than sell signals.',
    '<b>Data snooping.</b> Sullivan, Timmermann and White (1999, <i>Journal of Finance</i>) tested thousands of rules with a bootstrap that accounts for searching through many rules. The best rule\'s edge held in the original sample but not in the following ten years. The more rules and settings one tries, the more likely the best one is luck. The grid in the Strategy tester shows this on your own stock.',
    '<b>Patterns.</b> Lo, Mamaysky and Wang (2000, <i>Journal of Finance</i>) detected chart patterns with a statistical smoother and found that some of them carry a little information about the following days\' returns, but not enough by itself to trade on after costs.',
    '<b>Momentum is the best-supported idea.</b> Stocks that rose most over the past 3 to 12 months tended to keep outperforming for some months (Jegadeesh and Titman, 1993), and assets with a positive past-year return tended to keep rising (time-series momentum, Moskowitz, Ooi and Pedersen, 2012). FinZoid\'s own Algo Trader found that 12-1 momentum with risk rules beat its machine-learning model after costs.',
    '<b>Costs decide.</b> A rule that trades often pays charges each time. Indian delivery trades cost about 0.12% a side in STT, stamp duty and exchange fees before any slippage, and short-term gains are taxed at 20% against 12.5% for long-term.'));
  const pH = panel({ title: 'Using this honestly', span: 12 });
  pH.body.append(read(
    'Use rules to stay disciplined, not to predict. Decide the exit before the entry. Size each position so that a stop-loss costs a small, fixed share of the account. Test a rule on many stocks and on years you did not use to choose it. Practise in Paper Trading before using money.',
    'FinZoid is not registered with SEBI as an investment adviser or research analyst. Everything here is for learning: rule outputs are the mechanical result of the rules shown, not a recommendation to buy or sell any security.'));
  root.append(h('div', { class: 'grid' }, pI.el, pE.el, pH.el));
}
