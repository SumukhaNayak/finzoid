// Stock Desk: one page per stock, a market heatmap, sector rotation, seasonality and an options strategy builder.
import { h, panel, kpis, table, read, chartBox, seg, select, button, downloadCSV } from '../lib/ui.js';
import { draw, colors, line, bars, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, spct, fmt, int } from '../lib/format.js';
import { getMe, setMe, toggleWatch, isWatched } from '../lib/store.js';
import * as T from '../lib/ta.js';
import { bars as getBars } from '../lib/bars.js';
import { ready as liveReady, withLive, liveData } from '../lib/live.js';
import { symbols, picker, SETUPS } from './tech.js';
import { options } from './stock_opt.js';
import { liquidity, liqPanel } from './stock_liq.js';
import { analyse } from './stock_an.js';
import { parse as qParse, test as qTest, fieldsOf, FIELDS as QF, EXAMPLES as QEX } from '../lib/query.js';

export const meta = {
  title: 'Stock Desk',
  sub: 'Everything known about one stock on one page, every NIFTY 500 stock and ETF ranked by liquidity, the market as a heatmap, which sectors are gaining or losing strength, seasonality, and an options strategy builder on real NSE prices.',
  tabs: [['quote', 'Quote'], ['analyse', 'Analysis'], ['compare', 'Compare'], ['screen', 'Screener'], ['map', 'Market map'], ['rotation', 'Sector rotation'], ['season', 'Seasonality'], ['events', 'Results calendar'], ['liq', 'Liquidity'], ['options', 'Options builder']],
};

const DEF = { s: 'RELIANCE', per: '1y', mapBy: 'd1', mapSize: 'mcap', seas: 'NIFTY50', tail: 8 };
const getD = () => ({ ...DEF, ...(getMe().desk || {}) });
const setD = (p) => setMe({ desk: { ...getD(), ...p } });
const rerender = () => window.dispatchEvent(new CustomEvent('finzoid-rerender'));
const isUS = (id) => id.startsWith('US:');
// keep the symbol in the address so the page can be shared, without a second navigation
const setHashS = (id) => history.replaceState(null, '', location.hash.split('?')[0] + '?s=' + encodeURIComponent(id));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function render(root, tab, params = {}) {
  if (params.s && tab !== 'liq') { const s = decodeURIComponent(params.s).toUpperCase(); setD(tab === 'season' ? { seas: s } : { s }); }
  await liveReady();
  const c = colors();
  if (tab === 'options') return options(root, c, params);
  if (tab === 'liq') return liquidity(root, c, params);
  if (tab === 'analyse') return analyse(root, c, params);
  return ({ quote, compare, screen, map, rotation, season, events }[tab] || quote)(root, c);
}

// ------------------------------------------------------------------ helpers
const ret = (B, k) => (B.c.length - 1 - k >= 0 ? B.c[B.c.length - 1] / B.c[B.c.length - 1 - k] - 1 : null);
const cagr = (B, yrs) => { const k = Math.round(252 * yrs); return B.c.length - 1 - k >= 0 ? (B.c[B.c.length - 1] / B.c[B.c.length - 1 - k]) ** (1 / yrs) - 1 : null; };
function sd(a) { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); }
function betaVs(B, N) {
  const m = new Map(N.D.map((d, i) => [d, N.c[i]]));
  const x = [], y = [];
  for (let i = Math.max(1, B.c.length - 252); i < B.c.length; i++) {
    const a = m.get(B.D[i]), b = m.get(B.D[i - 1]);
    if (a && b) { y.push(Math.log(B.c[i] / B.c[i - 1])); x.push(Math.log(a / b)); }
  }
  if (x.length < 60) return null;
  const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
  let cv = 0, vx = 0;
  for (let i = 0; i < x.length; i++) { cv += (x[i] - mx) * (y[i] - my); vx += (x[i] - mx) ** 2; }
  return cv / vx;
}
function maxDD(c) { let pk = c[0], dd = 0; for (const v of c) { pk = Math.max(pk, v); dd = Math.min(dd, v / pk - 1); } return dd; }
// calendar-month returns: close of the month over the close of the month before; the running month is flagged
function monthly(B) {
  const out = []; let cur = null, base = null, last = null;
  for (let i = 0; i < B.D.length; i++) {
    const key = B.D[i].slice(0, 7);
    if (key !== cur) {
      if (cur !== null && base != null) out.push({ y: +cur.slice(0, 4), m: +cur.slice(5, 7) - 1, r: last / base - 1 });
      if (cur !== null) base = last;
      cur = key;
    }
    last = B.c[i];
  }
  if (cur !== null && base != null) out.push({ y: +cur.slice(0, 4), m: +cur.slice(5, 7) - 1, r: last / base - 1, part: true });
  return out;
}
function tstat(a) { if (a.length < 3) return null; const m = a.reduce((x, y) => x + y, 0) / a.length; return m / (sd(a) / Math.sqrt(a.length)); }
const median = (a) => { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

// ------------------------------------------------------------------ 1. Quote
async function quote(root, c) {
  const D = getD();
  const syms = await symbols();
  const s1 = syms.find((x) => x.id === D.s) || syms.find((x) => x.id === 'RELIANCE');
  const id = s1.id, us = isUS(id), cur = us ? '$' : 'Rs ';
  const bid = us ? 'US:SPY' : 'NIFTY50', bname = us ? 'S&P 500 (SPY)' : 'NIFTY 50';
  const [B0, N0, scan, fund, iv, cw, news, uni, usx] = await Promise.all([getBars(id), getBars(bid).catch(() => null), load('insights/ta_scan').catch(() => null),
    load('insights/fund').catch(() => null), load('insights/iv_latest').catch(() => null), load('insights/credit_watch').catch(() => null),
    load('news').catch(() => null), load('portal/universe'), us ? load('us/index').catch(() => null) : null]);
  const B = withLive(B0, id), N = N0 ? withLive(N0, bid) : null;
  const n = B.c.length - 1, px = B.c[n], d1 = px / B.c[n - 1] - 1;
  const f = fund && fund.rows[id];
  const u = uni.series.find((x) => x.t === id);
  const sector = u ? u.s : usx ? (usx.rows.find((r) => 'US:' + r.t === id) || {}).s : '';
  const sr = scan && scan.rows.find((r) => r.t === id);

  // header
  const hi = Math.max(...(B.ohlc ? B.h : B.c).slice(-252)), lo = Math.min(...(B.ohlc ? B.l : B.c).slice(-252));
  const n2 = (v) => Number(v).toLocaleString(us ? 'en-US' : 'en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const isIndex = /index/i.test(String(sector || ''));
  const pos = hi > lo ? (px - lo) / (hi - lo) : 0.5;
  const wb = button(isWatched(id) ? '★ On watchlist' : '☆ Add to watchlist', () => { toggleWatch(id); wb.textContent = isWatched(id) ? '★ On watchlist' : '☆ Add to watchlist'; }, 'sm');
  const fo = iv && iv.rows[id];
  const ctl = h('div', { class: 'plab-goal tech-ctl' }, picker(syms, id, (x) => { setD({ s: x }); setHashS(x); rerender(); }));
  const head = h('div', { class: 'sd-head' },
    h('div', { class: 'sd-id' }, h('div', { class: 'sd-name' }, s1.name), h('div', { class: 'sd-sub' }, [id.replace('US:', 'US · '), sector, f && f.ind].filter(Boolean).join(' · '))),
    h('div', { class: 'sd-px' }, h('div', { class: 'sd-big' }, (isIndex ? '' : cur) + n2(px)),
      h('div', { class: d1 >= 0 ? 'pos' : 'neg' }, `${spct(d1, 2)} · ${B.live ? (B.live.open ? 'delayed, ' : 'close, ') + B.live.label : 'close of ' + B.D[n]}`)),
    h('div', { class: 'sd-range' }, h('div', { class: 'sd-rl' }, '52-week range'), h('div', { class: 'sd-bar' }, h('i', { style: { left: `${(100 * pos).toFixed(1)}%` } })),
      h('div', { class: 'sd-rv' }, h('span', {}, n2(lo)), h('span', {}, n2(hi)))),
    h('div', { class: 'sd-act' }, wb, us ? null : h('a', { class: 'btn sm primary', href: `#/stock/analyse?s=${encodeURIComponent(id)}` }, 'Full analysis'), h('a', { class: 'btn sm', href: `#/tech/chart?s=${encodeURIComponent(id)}` }, 'Full chart'),
      h('a', { class: 'btn sm', href: '#/stock/compare', onclick: () => { const cur1 = getD().cmp || ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY']; setD({ cmp: [id, ...cur1.filter((x) => x !== id)].slice(0, 4) }); } }, 'Compare'),
      h('a', { class: 'btn sm', href: `#/paper/trade?m=${us ? 'us' : 'in'}&s=${encodeURIComponent(id.replace('US:', ''))}` }, 'Paper-trade'),
      fo ? h('a', { class: 'btn sm', href: `#/options/builder?u=${encodeURIComponent(id)}` }, 'Options') : null));

  // fundamentals
  let kF = null;
  if (f) {
    const peers = uni.series.filter((x) => (x.g === 'NIFTY 100' || x.g === 'NIFTY 500') && x.s === sector).map((x) => fund.rows[x.t]).filter(Boolean);
    const mPE = median(peers.map((p) => p.pe)), mPB = median(peers.map((p) => p.pb)), mROE = median(peers.map((p) => p.roe));
    kF = kpis([
      { l: 'Market value', v: f.mcap >= 1e5 ? `Rs ${fmt(f.mcap / 1e5, 2)} lakh cr` : `Rs ${int(f.mcap)} cr`, d: f.emp ? `${int(f.emp)} employees` : '' },
      { l: 'Price to earnings', v: f.pe ? fmt(f.pe, 1) : '–', d: mPE ? `sector median ${fmt(mPE, 1)}` : '' },
      { l: 'Price to book', v: f.pb ? fmt(f.pb, 2) : '–', d: mPB ? `sector median ${fmt(mPB, 2)}` : '' },
      { l: 'Return on equity', v: f.roe != null ? pct(f.roe, 1) : '–', d: mROE != null ? `sector median ${pct(mROE, 1)}` : '' },
      { l: 'Debt to equity', v: f.de != null ? fmt(f.de, 2) : '–', d: f.de == null ? 'not shown for banks and some others' : 'times' },
      { l: 'Dividend yield', v: f.dy != null ? pct(f.dy, 2) : '–', d: f.epsg != null ? `profit growth ${spct(f.epsg, 0)} (latest quarter vs a year ago)` : '' },
    ]);
  }

  // price chart
  const PER = { '3m': 63, '6m': 126, '1y': 252, '3y': 756, '5y': 1260, max: 1e9 };
  const k0 = Math.max(0, n - PER[D.per]);
  const s200 = T.sma(B.c, 200), s50 = T.sma(B.c, 50);
  const pC = panel({ title: 'Price', sub: `${cur.trim() === 'Rs' ? 'rupees' : 'US dollars'}, adjusted for splits, bonuses and dividends · ${bname} rebased to the same start, dashed`, span: 8 });
  const cC = chartBox('tall'); pC.body.append(seg({ options: Object.keys(PER).map((k) => [k, k]), value: D.per, onChange: (v) => { setD({ per: v }); rerender(); } }), cC);
  const tr = [line(B.D.slice(k0), B.c.slice(k0), s1.name, c.accent), line(B.D.slice(k0), s50.slice(k0), '50-day average', c.c[1], { line: { width: 1 } }), line(B.D.slice(k0), s200.slice(k0), '200-day average', c.c[2], { line: { width: 1 } })];
  if (N) {
    const m = new Map(N.D.map((d, i) => [d, N.c[i]]));
    const b0 = m.get(B.D[k0]);
    if (b0) tr.push(line(B.D.slice(k0), B.D.slice(k0).map((d) => (m.has(d) ? m.get(d) / b0 * B.c[k0] : null)), bname + ' (rebased)', c.text2, { line: { width: 1, dash: 'dot' }, connectgaps: true }));
  }

  // returns and risk
  const pR = panel({ title: 'Returns and risk', sub: `against ${bname}`, span: 4, flush: true });
  const RR = [['1 week', 5], ['1 month', 21], ['3 months', 63], ['6 months', 126], ['1 year', 252]];
  const rrows = RR.map(([l, k]) => ({ l, a: ret(B, k), b: N ? ret(N, k) : null }));
  rrows.push({ l: '3 years, a year', a: cagr(B, 3), b: N ? cagr(N, 3) : null }, { l: '5 years, a year', a: cagr(B, 5), b: N ? cagr(N, 5) : null });
  const lr = []; for (let i = Math.max(1, n - 252); i <= n; i++) lr.push(Math.log(B.c[i] / B.c[i - 1]));
  const beta = N ? betaVs(B, N) : null;
  pR.body.append(table({ columns: [{ key: 'l', label: 'Period', nosort: true }, { key: 'a', label: id.replace('US:', ''), num: true, nosort: true, fmt: (v) => (v == null ? '–' : spct(v, 1)), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'b', label: us ? 'SPY' : 'NIFTY', num: true, nosort: true, fmt: (v) => (v == null ? '–' : spct(v, 1)), cls: (v) => (v >= 0 ? 'pos' : 'neg') }], rows: rrows, maxHeight: 0 }),
  kpis([{ l: 'Volatility, 1 year', v: pct(sd(lr) * Math.sqrt(252), 1) }, { l: 'Beta, 1 year', v: beta == null ? '–' : fmt(beta, 2), d: `vs ${us ? 'SPY' : 'NIFTY'}` },
    { l: 'Worst fall, 5 years', v: pct(maxDD(B.c.slice(-1260)), 1), tone: 'neg' }, { l: 'From 52-week high', v: spct(px / hi - 1, 1) }]));

  // technicals now
  const rsi = T.rsi(B.c)[n], mc = T.macd(B.c), hist = mc.hist[n];
  const ad = B.ohlc ? T.adx(B.h, B.l, B.c) : null;
  const trend = s200[n] == null ? 'not enough history' : px > s50[n] && s50[n] > s200[n] ? 'up' : px < s50[n] && s50[n] < s200[n] ? 'down' : 'mixed';
  const pT = panel({ title: 'Technical picture', sub: 'on the last price', span: 4, cls: 'wrapcells', flush: true,
    actions: [h('a', { class: 'btn sm', href: `#/tech/test?s=${encodeURIComponent(id)}` }, 'Test a rule')] });
  const trows = [
    ['Trend', trend === 'up' ? 'Up: price above the 50-day, 50-day above the 200-day' : trend === 'down' ? 'Down: price below the 50-day, 50-day below the 200-day' : trend === 'mixed' ? 'Mixed: the averages disagree' : trend],
    ['RSI (14 days)', `${fmt(rsi, 0)}: ${rsi > 70 ? 'stretched upward' : rsi < 30 ? 'stretched downward' : 'neither stretched nor oversold'}`],
    ['MACD', hist >= 0 ? 'above its signal line: short-term momentum rising' : 'below its signal line: short-term momentum falling'],
  ];
  if (ad) trows.push(['ADX', `${fmt(ad.adx[n], 0)}: ${ad.adx[n] > 25 ? 'a strong trend' : 'no strong trend'}, ${ad.pdi[n] > ad.mdi[n] ? 'buyers stronger' : 'sellers stronger'}`]);
  if (sr && sr.mrank != null) trows.push(['Momentum rank', `${sr.mrank} of 100 among NIFTY 100 stocks (12-month return skipping the last month)`]);
  if (sr && sr.setups.length) trows.push(['Today\'s setups', sr.setups.map((x) => SETUPS[x] || x).join(', ')]);
  const SC = await load('insights/algo/scores').catch(() => null);
  if (SC && SC.rows[id]) { const rk = SC.rows[id][1], q = Math.min(5, Math.max(1, Math.ceil(rk * 5))); trows.push(['Algo model', h('span', {}, `rank ${Math.round(rk * 100)}% of ${Object.keys(SC.rows).length} (${['', 'bottom fifth', 'lower middle', 'middle', 'upper middle', 'top fifth'][q]}) as of ${SC.asof}, shown ${SC.delay} trading days late; a weak signal. `, h('a', { href: '#/plab/outlook' }, 'Its record'))]); }
  pT.body.append(table({ columns: [{ key: 0, label: 'Reading', nosort: true }, { key: 1, label: 'What it says', nosort: true }], rows: trows, maxHeight: 0 }));

  // options, credit, news, liquidity
  const extra = [];
  if (!us) { const lp = await liqPanel(id).catch(() => null); if (lp) extra.push(lp); }
  if (!us) { const cp = await import('./climate.js').then((m) => m.climatePanel(id)).catch(() => null); if (cp) extra.push(cp); }
  if (fo) {
    const p = panel({ title: 'Options market', sub: `implied volatility from NSE option prices, ${iv.date}`, span: 4,
      actions: [h('a', { class: 'btn sm', href: `#/options/builder?u=${encodeURIComponent(id)}` }, 'Build a strategy')] });
    p.body.append(kpis([{ l: 'Implied volatility', v: fmt(fo.iv, 1) + '%', d: `IV rank ${fmt(fo.rank, 0)} of 100 over ${fo.n} days` },
      { l: 'Recent realised', v: fmt(fo.rv20, 1) + '%', d: '20-day' }, { l: 'Volatility premium', v: (fo.vrp >= 0 ? '+' : '') + fmt(fo.vrp, 1), d: 'implied minus realised, points', tone: fo.vrp > 0 ? '' : 'neg' },
      { l: 'Skew', v: fmt(fo.skew, 1), d: 'put IV minus call IV, points' }]));
    extra.push(p.el);
  }
  const cr = cw && cw.rows.find((r) => r.s === id);
  if (cr) {
    const p = panel({ title: 'Credit watch', sub: `market-implied default probability (Merton model), ${cw.date}`, span: 4,
      actions: [h('a', { class: 'btn sm', href: '#/today/credit' }, 'Credit watch list')] });
    p.body.append(kpis([{ l: 'One-year default probability', v: pct(cr.pd, 2), tone: cr.flag_hi ? 'neg' : '' }, { l: 'Six months ago', v: pct(cr.pd6m, 2), d: `${fmt(cr.ratio6m, 1)} times now` },
      { l: 'Distance to default', v: fmt(cr.dd, 2), d: 'standard deviations' }, { l: 'Flags', v: cr.flag_hi ? 'High' : cr.flag_up ? 'Rising fast' : 'None', tone: cr.flag_hi || cr.flag_up ? 'neg' : 'pos' }]));
    extra.push(p.el);
  }
  const items = news && !us ? news.items.filter((it) => (it.cos || []).includes(id)).sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, 8) : [];
  if (items.length) {
    const p = panel({ title: 'In the news', sub: 'headlines that name the company; tone from FinBERT, −1 to +1', span: 4, flush: true, cls: 'wrapcells' });
    p.body.append(table({ columns: [{ key: 'time', label: 'Date', fmt: (v) => v.slice(0, 10) }, { key: 'title', label: 'Headline', nosort: true, fmt: (v, r) => h('a', { href: r.link, target: '_blank', rel: 'noopener' }, v) },
      { key: 's', label: 'Tone', num: true, fmt: (v) => fmt(v, 2), cls: (v) => (v > 0.2 ? 'pos' : v < -0.2 ? 'neg' : '') }], rows: items, maxHeight: 340 }));
    extra.push(p.el);
  }

  // seasonality, peers, about
  const mo = monthly(B).filter((x) => !x.part);
  const avg = MONTHS.map((_, m) => { const a = mo.filter((x) => x.m === m).map((x) => x.r); return { m, a: a.length ? a.reduce((s, v) => s + v, 0) / a.length : null, up: a.filter((v) => v > 0).length / (a.length || 1), n: a.length }; });
  const pS = panel({ title: 'Average return by calendar month', sub: `${mo.length ? mo[0].y : ''} to ${mo.length ? mo[mo.length - 1].y : ''} · bar colour shows the share of years the month was up`, span: 4,
    actions: [h('a', { class: 'btn sm', href: `#/stock/season?s=${encodeURIComponent(id)}` }, 'Full seasonality')] });
  const cS = chartBox(); pS.body.append(cS);

  let pP = null;
  if (f && fund) {
    const rows = uni.series.filter((x) => (x.g === 'NIFTY 100' || x.g === 'NIFTY 500') && x.s === sector && fund.rows[x.t]).map((x) => {
      const q = fund.rows[x.t], sc = scan && scan.rows.find((r) => r.t === x.t);
      return { t: x.t, n: x.n, mcap: q.mcap, pe: q.pe, pb: q.pb, roe: q.roe, r1y: sc ? sc.r1y : null, trend: sc ? sc.trend : null, me: x.t === id };
    }).sort((a, b) => b.mcap - a.mcap);
    pP = panel({ title: `Peers in ${sector}`, sub: 'NIFTY 500 companies in the same sector · click a row to open it', span: 8, flush: true });
    pP.body.append(table({ columns: [{ key: 'n', label: 'Company' }, { key: 'mcap', label: 'Value, Rs cr', num: true, fmt: (v) => int(v) }, { key: 'pe', label: 'P/E', num: true, fmt: (v) => (v ? fmt(v, 1) : '–') },
      { key: 'pb', label: 'P/B', num: true, fmt: (v) => (v ? fmt(v, 2) : '–') }, { key: 'roe', label: 'ROE', num: true, fmt: (v) => (v == null ? '–' : pct(v, 1)) },
      { key: 'r1y', label: '1 year', num: true, fmt: (v) => (v == null ? '–' : spct(v, 1)), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'trend', label: 'Trend', cls: (v) => (v === 'up' ? 'pos' : v === 'down' ? 'neg' : '') }],
    rows, maxHeight: 360, rowClass: (r) => (r.me ? 'hl' : ''), onRowClick: (r) => { setD({ s: r.t }); setHashS(r.t); rerender(); } }));
  }
  const about = f && f.about ? panel({ title: 'About the company', span: 4 }) : null;
  if (about) about.body.append(read(f.about, f.web ? `<a href="${f.web}" target="_blank" rel="noopener">${f.web.replace(/^https?:\/\//, '')}</a>` : ''));

  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, head), kF ? h('div', { class: 's12' }, kF) : null,
    pC.el, pR.el, pT.el, ...extra, pS.el, pP ? pP.el : null, about ? about.el : null,
    h('div', { class: 's12' }, read(`Prices: NSE via Yahoo Finance, delayed by up to about 15 minutes during market hours. Company ratios: Yahoo Finance, latest reported figures${fund ? ', refreshed ' + fund.built.slice(0, 10) : ''}; check them against the annual report before relying on them. Nothing here is a recommendation.`))));
  await draw(cC, tr, { hovermode: 'x unified', yaxis: { type: D.per === '5y' || D.per === 'max' ? 'log' : 'linear', title: { text: cur.trim() } }, legend: { orientation: 'h', y: -0.15 } });
  await draw(cS, [bars(MONTHS, avg.map((x) => x.a), 'Average', avg.map((x) => (x.up >= 0.6 ? c.pos : x.up <= 0.4 ? c.neg : c.faint)),
    { customdata: avg.map((x) => `${pct(x.up, 0)} of ${x.n} years up`), hovertemplate: '%{x}: %{y:.1%}<br>%{customdata}<extra></extra>' })],
  { yaxis: { tickformat: '.0%' }, xaxis: { tickangle: 0 }, showlegend: false, bargap: 0.25 });
}

// ------------------------------------------------------------------ 2. Market map
async function map(root, c) {
  const D = getD();
  const [scan, fund, uni] = await Promise.all([load('insights/ta_scan'), load('insights/fund').catch(() => null), load('portal/universe')]);
  const LQ = liveData();
  const live = LQ && LQ.in && LQ.in.date > scan.date;
  const name = new Map(uni.series.map((x) => [x.t, x.n]));
  const BY = { d1: ['Today', 0.03], r1m: ['1 month', 0.1], r3m: ['3 months', 0.15], r6m: ['6 months', 0.25], r1y: ['1 year', 0.4], d200: ['Distance from 200-day average', 0.15], rsi: ['RSI', 0] };
  const val = (r) => {
    if (D.mapBy === 'd1') { const q = live && LQ.in.rows[r.t]; return q && q.prev ? q.p / q.prev - 1 : r.ch1; }
    return r[D.mapBy];
  };
  const big = D.mapU !== '500';
  const rows = scan.rows.filter((r) => r.mrank != null && (!big || r.g === 'NIFTY 100')).map((r) => ({ t: r.t, n: name.get(r.t) || r.t, s: r.s, v: val(r), w: D.mapSize === 'mcap' && fund && fund.rows[r.t] ? fund.rows[r.t].mcap : 1 }));
  const secs = [...new Set(rows.map((r) => r.s))];
  const secAvg = secs.map((s) => { const a = rows.filter((r) => r.s === s && r.v != null); const w = a.reduce((x, r) => x + r.w, 0); return { s, v: w ? a.reduce((x, r) => x + r.v * r.w, 0) / w : null, n: a.length, w }; }).sort((a, b) => b.w - a.w);
  const isRsi = D.mapBy === 'rsi';
  const fv = (v) => (v == null ? '–' : isRsi ? fmt(v, 0) : spct(v, 1));
  const ctl = h('div', { class: 'plab-goal' },
    seg({ label: 'Colour by', options: Object.entries(BY).map(([k, [l]]) => [k, l]), value: D.mapBy, onChange: (v) => { setD({ mapBy: v }); rerender(); } }),
    seg({ label: 'Companies', options: [['100', 'NIFTY 100'], ['500', 'NIFTY 500']], value: big ? '100' : '500', onChange: (v) => { setD({ mapU: v }); rerender(); } }),
    seg({ label: 'Tile size', options: [['mcap', 'Market value'], ['eq', 'Equal']], value: D.mapSize, onChange: (v) => { setD({ mapSize: v }); rerender(); } }));
  const p = panel({ title: `${big ? 'NIFTY 100' : 'NIFTY 500'} heatmap: ${BY[D.mapBy][0].toLowerCase()}`, sub: `${D.mapBy === 'd1' && live ? 'delayed prices, ' + LQ.in.date : 'close of ' + scan.date} · grouped by sector · click a sector to zoom, a company to open its page`, span: 12 });
  const cc = chartBox(); cc.style.height = '640px'; p.body.append(cc);
  const pT = panel({ title: 'Sectors', sub: 'weighted by tile size', span: 12, flush: true });
  pT.body.append(table({ columns: [{ key: 's', label: 'Sector' }, { key: 'n', label: 'Companies', num: true }, { key: 'v', label: BY[D.mapBy][0], num: true, fmt: fv, cls: (v) => (isRsi ? '' : v >= 0 ? 'pos' : 'neg') },
    { key: 'best', label: 'Best', nosort: true }, { key: 'worst', label: 'Worst', nosort: true }],
  rows: secAvg.map((x) => { const a = rows.filter((r) => r.s === x.s && r.v != null).sort((p1, p2) => p2.v - p1.v); return { ...x, best: a.length ? `${a[0].t} ${fv(a[0].v)}` : '', worst: a.length ? `${a[a.length - 1].t} ${fv(a[a.length - 1].v)}` : '' }; }),
  maxHeight: 0, initialSort: ['v', -1] }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), p.el, pT.el));
  const lim = BY[D.mapBy][1];
  const ROOT = big ? 'NIFTY 100' : 'NIFTY 500';
  const ids = [ROOT, ...secAvg.map((x) => 'sec:' + x.s), ...rows.map((r) => r.t)];
  const cv = [isRsi ? 50 : 0, ...secAvg.map((x) => x.v), ...rows.map((r) => r.v)];
  await draw(cc, [{
    type: 'treemap', ids, labels: [ROOT, ...secAvg.map((x) => x.s), ...rows.map((r) => r.t)], parents: ['', ...secAvg.map(() => ROOT), ...rows.map((r) => 'sec:' + r.s)],
    values: [0, ...secAvg.map(() => 0), ...rows.map((r) => r.w)], branchvalues: 'remainder',
    text: ['', ...secAvg.map((x) => fv(x.v)), ...rows.map((r) => fv(r.v))], textinfo: 'label+text',
    hovertext: [ROOT, ...secAvg.map((x) => `${x.s}, ${x.n} companies`), ...rows.map((r) => r.n)], hovertemplate: '<b>%{hovertext}</b><br>%{text}<extra></extra>',
    marker: { colors: cv, colorscale: [[0, c.neg], [0.5, c.panel2], [1, c.pos]], cmin: isRsi ? 30 : -lim, cmax: isRsi ? 70 : lim, cmid: isRsi ? 50 : 0, line: { color: c.panel, width: 1 } },
    tiling: { pad: 2 }, pathbar: { visible: true }, textfont: { color: c.text },
  }], { margin: { l: 4, r: 4, t: 24, b: 4 } });
  if (cc.on) cc.on('plotly_click', (e) => { const pt = e.points && e.points[0]; if (pt && pt.id && !pt.id.startsWith('sec:') && pt.id !== ROOT) { location.hash = `#/stock/quote?s=${encodeURIComponent(pt.id)}`; return false; } return true; });
}

// ------------------------------------------------------------------ 3. Sector rotation
const SECT = ['NIFTY BANK', 'NIFTY FIN SERVICE', 'NIFTY PSU BANK', 'NIFTY IT', 'NIFTY PHARMA', 'NIFTY FMCG', 'NIFTY AUTO', 'NIFTY METAL', 'NIFTY ENERGY', 'NIFTY REALTY', 'NIFTY INFRA', 'NIFTY MEDIA', 'NIFTY MIDCAP 100', 'NIFTY SMLCAP 100'];
const QUAD = { L: 'Leading', W: 'Weakening', G: 'Lagging', I: 'Improving' };
export function rrg(dates, sect, bench, { look = 26, mom = 4 } = {}) {
  const ff = (a) => { let p = null; return a.map((v) => (v == null ? p : (p = v))); };
  const B = ff(bench), S = ff(sect);
  const idx = []; for (let i = dates.length - 1; i >= 0; i -= 5) idx.unshift(i);
  const rs = idx.map((i) => (S[i] && B[i] ? S[i] / B[i] : null));
  const ratio = rs.map((v, w) => { if (w < look - 1 || v == null) return null; const win = rs.slice(w - look + 1, w + 1); if (win.some((x) => x == null)) return null; return 100 * v / (win.reduce((a, x) => a + x, 0) / look); });
  const momentum = ratio.map((v, w) => (w >= mom && v != null && ratio[w - mom] != null ? 100 * v / ratio[w - mom] : null));
  const quad = ratio.map((x, w) => (x == null || momentum[w] == null ? null : x >= 100 ? (momentum[w] >= 100 ? 'L' : 'W') : (momentum[w] >= 100 ? 'I' : 'G')));
  return { idx, d: idx.map((i) => dates[i]), S: idx.map((i) => S[i]), B: idx.map((i) => B[i]), ratio, momentum, quad };
}
async function rotation(root, c) {
  const D = getD();
  const mk = await load('market');
  // leave out an index whose data stopped (the source sometimes drops one)
  const fresh = (a) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return i >= a.length - 6; return false; };
  const stale = SECT.filter((s) => mk.series[s] && !fresh(mk.series[s]));
  const R = SECT.filter((s) => mk.series[s] && fresh(mk.series[s])).map((s) => ({ s, ...rrg(mk.date, mk.series[s], mk.series['NIFTY 50']) }));
  const W = R[0].idx.length, tail = D.tail;
  const qc = { L: c.pos, W: c.warn, G: c.neg, I: c.accent };
  // does the quadrant tell us anything about the next 4 weeks? non-overlapping 4-week steps
  const fwd = { L: [], W: [], G: [], I: [] }, spread = [];
  for (let w = 30; w + 4 < W; w += 4) {
    const byQ = { L: [], G: [] };
    for (const r of R) {
      const q = r.quad[w]; if (!q || !r.S[w] || !r.S[w + 4]) continue;
      const x = (r.S[w + 4] / r.S[w]) / (r.B[w + 4] / r.B[w]) - 1;
      fwd[q].push(x); if (byQ[q]) byQ[q].push(x);
    }
    if (byQ.L.length && byQ.G.length) spread.push(byQ.L.reduce((a, v) => a + v, 0) / byQ.L.length - byQ.G.reduce((a, v) => a + v, 0) / byQ.G.length);
  }
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const ts = tstat(spread);
  const ctl = h('div', { class: 'plab-goal' }, seg({ label: 'Tail', options: [[4, '4 weeks'], [8, '8 weeks'], [13, '13 weeks']], value: tail, onChange: (v) => { setD({ tail: +v }); rerender(); } }));
  const p = panel({ title: 'Relative rotation: sector indices against NIFTY 50', sub: `weekly, to ${R[0].d[W - 1]} · the dot is this week, the line is the path over the tail`, span: 8 });
  const cc = chartBox(); cc.style.height = '560px'; p.body.append(cc);
  const pQ = panel({ title: 'Does the quadrant predict the next 4 weeks?', sub: `${R[0].d[30]} to ${R[0].d[W - 5]}, non-overlapping 4-week periods`, span: 4, flush: true });
  pQ.body.append(table({ columns: [{ key: 'q', label: 'Quadrant' }, { key: 'm', label: 'Next 4 weeks vs NIFTY', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'hit', label: 'Beat NIFTY', num: true, fmt: (v) => pct(v, 0) }, { key: 'n', label: 'Cases', num: true }],
  rows: ['L', 'W', 'G', 'I'].map((q) => ({ q: QUAD[q], m: mean(fwd[q]), hit: fwd[q].filter((x) => x > 0).length / (fwd[q].length || 1), n: fwd[q].length })), maxHeight: 0 }),
  read(`Leading minus Lagging averaged <b>${spct(mean(spread), 2)}</b> per 4 weeks over ${spread.length} periods (t = ${fmt(ts, 2)}). ${Math.abs(ts) < 2 ? 'That is within what chance alone would often produce, so the picture describes where strength has been more than it predicts where it goes.' : 'That is unlikely to be chance alone, but it is one test on one market and ignores trading costs.'}`));
  const rows = R.map((r) => { const w = W - 1; const rr = (k) => (w - k >= 0 ? r.S[w] / r.S[w - k] - 1 : null); return { s: r.s.replace('NIFTY ', ''), q: QUAD[r.quad[w]] || '–', x: r.ratio[w], y: r.momentum[w], w1: rr(1), m1: rr(4), m3: rr(13), m6: rr(26), y1: rr(52), rel3: w >= 13 ? (r.S[w] / r.S[w - 13]) / (r.B[w] / r.B[w - 13]) - 1 : null }; });
  const pT = panel({ title: 'Sector returns', sub: 'weekly closes', span: 12, flush: true });
  const P = (v) => (v == null ? '–' : spct(v, 1)), cl = (v) => (v >= 0 ? 'pos' : 'neg');
  pT.body.append(table({ columns: [{ key: 's', label: 'Index' }, { key: 'q', label: 'Quadrant', cls: (v) => ({ Leading: 'pos', Lagging: 'neg', Weakening: 'warn' }[v] || '') },
    { key: 'x', label: 'Strength', num: true, fmt: (v) => fmt(v, 1) }, { key: 'y', label: 'Momentum', num: true, fmt: (v) => fmt(v, 1) },
    { key: 'w1', label: '1 week', num: true, fmt: P, cls: cl }, { key: 'm1', label: '1 month', num: true, fmt: P, cls: cl }, { key: 'm3', label: '3 months', num: true, fmt: P, cls: cl },
    { key: 'm6', label: '6 months', num: true, fmt: P, cls: cl }, { key: 'y1', label: '1 year', num: true, fmt: P, cls: cl }, { key: 'rel3', label: '3 months vs NIFTY', num: true, fmt: P, cls: cl }],
  rows, maxHeight: 0, initialSort: ['rel3', -1] }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), p.el, pQ.el, pT.el, h('div', { class: 's12' }, read(
    '<b>How to read it.</b> Strength (across) compares a sector\'s price relative to NIFTY 50 with its own 26-week average: above 100 means the sector has been beating the market lately. Momentum (up) is the change in strength over 4 weeks: above 100 means that lead is growing. Sectors tend to move round the chart clockwise: Improving, Leading, Weakening, Lagging.',
    'Relative Rotation Graphs were created by Julius de Kempenaer. His exact formulas are not published, so this page uses the simple open version described above; the dots will not match commercial charts exactly. Index data: NSE via the daily market file.' + (stale.length ? ` Left out because their data stopped updating: ${stale.map((s) => s.replace('NIFTY ', '')).join(', ')}.` : '')))));
  const tr = [];
  let lim = 2;
  for (const r of R) {
    const a = Math.max(0, W - tail), xs = r.ratio.slice(a), ys = r.momentum.slice(a), q = r.quad[W - 1];
    xs.concat(ys).forEach((v) => { if (v != null) lim = Math.max(lim, Math.abs(v - 100) * 1.15); });
    tr.push({ type: 'scatter', mode: 'lines+markers', x: xs, y: ys, line: { color: withAlpha(qc[q] || c.faint, 0.5), width: 1.5 }, marker: { size: 4, color: withAlpha(qc[q] || c.faint, 0.5) }, hoverinfo: 'skip', showlegend: false });
    tr.push({ type: 'scatter', mode: 'markers+text', x: [xs[xs.length - 1]], y: [ys[ys.length - 1]], text: [r.s.replace('NIFTY ', '')], textposition: 'top center', textfont: { size: 10, color: c.text2 },
      marker: { size: 10, color: qc[q] || c.faint, line: { color: c.panel, width: 2 } }, showlegend: false,
      hovertemplate: `<b>${r.s}</b><br>${QUAD[q] || ''}<br>Strength %{x:.1f}<br>Momentum %{y:.1f}<extra></extra>` });
  }
  const box = (x0, x1, y0, y1, col) => ({ type: 'rect', x0, x1, y0, y1, fillcolor: withAlpha(col, 0.06), line: { width: 0 }, layer: 'below' });
  const L = 100 + lim, l = 100 - lim;
  await draw(cc, tr, {
    xaxis: { range: [l, L], title: { text: 'Strength (relative to NIFTY, vs its 26-week average)' }, zeroline: false }, yaxis: { range: [l, L], title: { text: 'Momentum (4-week change in strength)' }, zeroline: false },
    shapes: [box(100, L, 100, L, c.pos), box(100, L, l, 100, c.warn), box(l, 100, l, 100, c.neg), box(l, 100, 100, L, c.accent),
      { type: 'line', x0: 100, x1: 100, y0: l, y1: L, line: { color: c.line2, width: 1 } }, { type: 'line', x0: l, x1: L, y0: 100, y1: 100, line: { color: c.line2, width: 1 } }],
    annotations: [['Leading', L, L, 'right', 'top', c.pos], ['Weakening', L, l, 'right', 'bottom', c.warn], ['Lagging', l, l, 'left', 'bottom', c.neg], ['Improving', l, L, 'left', 'top', c.accent]]
      .map(([t, x, y, xa, ya, col]) => ({ text: t, x, y, xanchor: xa, yanchor: ya, showarrow: false, font: { color: col, size: 12 } })),
    hovermode: 'closest',
  });
}

// ------------------------------------------------------------------ 4. Seasonality
async function season(root, c) {
  const D = getD();
  const syms = await symbols();
  const s1 = syms.find((x) => x.id === D.seas) || syms.find((x) => x.id === 'NIFTY50');
  const B = await getBars(s1.id);
  const mo = monthly(B), full = mo.filter((x) => !x.part);
  const years = [...new Set(mo.map((x) => x.y))];
  const z = years.map((y) => MONTHS.map((_, m) => { const x = mo.find((q) => q.y === y && q.m === m); return x ? x.r : null; }));
  const stats = MONTHS.map((l, m) => { const a = full.filter((x) => x.m === m).map((x) => x.r); return { l, avg: a.length ? a.reduce((s, v) => s + v, 0) / a.length : null, med: median(a), up: a.filter((v) => v > 0).length / (a.length || 1), n: a.length, t: tstat(a), best: a.length ? Math.max(...a) : null, worst: a.length ? Math.min(...a) : null }; });
  // day of the week, from daily closes
  const dw = [[], [], [], [], []];
  for (let i = 1; i < B.c.length; i++) { const wd = new Date(B.D[i] + 'T00:00:00Z').getUTCDay(); if (wd >= 1 && wd <= 5) dw[wd - 1].push(B.c[i] / B.c[i - 1] - 1); }
  const dws = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((l, i) => ({ l, avg: dw[i].reduce((s, v) => s + v, 0) / (dw[i].length || 1), up: dw[i].filter((v) => v > 0).length / (dw[i].length || 1), n: dw[i].length, t: tstat(dw[i]) }));
  const sig = stats.filter((x) => x.t != null && Math.abs(x.t) >= 2).map((x) => x.l);
  const ctl = h('div', { class: 'plab-goal tech-ctl' }, picker(syms, s1.id, (x) => { setD({ seas: x }); setHashS(x); rerender(); }));
  const p = panel({ title: `${s1.name}: return in each calendar month`, sub: `${years[0]} to ${years[years.length - 1]}, the running month is shown but left out of the averages`, span: 12 });
  const cc = chartBox(); cc.style.height = `${Math.max(320, 26 * years.length + 90)}px`; p.body.append(cc);
  const pM = panel({ title: 'By month', span: 7, flush: true });
  pM.body.append(table({ columns: [{ key: 'l', label: 'Month', nosort: true }, { key: 'avg', label: 'Average', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'med', label: 'Median', num: true, fmt: (v) => spct(v, 2) },
    { key: 'up', label: 'Years up', num: true, fmt: (v) => pct(v, 0) }, { key: 'n', label: 'Years', num: true }, { key: 't', label: 't-stat', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 2)), cls: (v) => (Math.abs(v) >= 2 ? 'strong' : '') },
    { key: 'best', label: 'Best', num: true, fmt: (v) => spct(v, 1) }, { key: 'worst', label: 'Worst', num: true, fmt: (v) => spct(v, 1) }], rows: stats, maxHeight: 0 }));
  const pW = panel({ title: 'By day of the week', sub: 'close to close', span: 5, flush: true });
  pW.body.append(table({ columns: [{ key: 'l', label: 'Day', nosort: true }, { key: 'avg', label: 'Average', num: true, fmt: (v) => spct(v, 3), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'up', label: 'Days up', num: true, fmt: (v) => pct(v, 0) }, { key: 'n', label: 'Days', num: true }, { key: 't', label: 't-stat', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 2)) }], rows: dws, maxHeight: 0 }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), p.el, pM.el, pW.el, h('div', { class: 's12' }, read(
    `<b>Reading this honestly.</b> Each month has only about ${stats[0].n} years of data, so one big year can make a month look good or bad. A t-statistic above 2 in size is the usual bar for "probably not chance", but with 12 months tested, about one in two such tables shows a month passing that bar by luck alone. ${sig.length ? `Here ${sig.join(', ')} ${sig.length > 1 ? 'pass' : 'passes'} it; treat that as a lead to check, not a pattern to trade.` : 'Here no month passes it.'}`,
    'Known seasonal patterns in the research, such as the January effect (Rozeff and Kinney 1976) and "sell in May" (Bouman and Jacobsen 2002), have weakened in many markets since they were published.'))));
  const lim = 0.1;
  await draw(cc, [{ type: 'heatmap', x: MONTHS, y: years.map(String), z, zmid: 0, zmin: -lim, zmax: lim, colorscale: [[0, c.neg], [0.5, c.panel2], [1, c.pos]], xgap: 2, ygap: 2,
    text: z.map((r) => r.map((v) => (v == null ? '' : (v >= 0 ? '+' : '') + (v * 100).toFixed(1)))), texttemplate: '%{text}', textfont: { size: 10, color: c.text },
    hovertemplate: '%{x} %{y}: %{z:.2%}<extra></extra>', colorbar: { tickformat: '.0%', thickness: 10 } }],
  { yaxis: { autorange: 'reversed', type: 'category' }, xaxis: { side: 'top' }, margin: { t: 30 } });
}

// ------------------------------------------------------------------ 5. Screener
const FILTERS = [
  ['pe_max', 'P/E at most', (r) => r.pe, 'max', 1], ['pb_max', 'P/B at most', (r) => r.pb, 'max', 1],
  ['roe_min', 'ROE at least, %', (r) => r.roe, 'min', 100], ['de_max', 'Debt to equity at most', (r) => r.de, 'max', 1],
  ['dy_min', 'Dividend yield at least, %', (r) => r.dy, 'min', 100], ['g_min', 'Profit growth at least, %', (r) => r.epsg, 'min', 100],
  ['r1y_min', '1-year return at least, %', (r) => r.r1y, 'min', 100], ['mr_min', 'Momentum rank at least', (r) => r.mrank, 'min', 1],
  ['rsi_min', 'RSI at least', (r) => r.rsi, 'min', 1], ['rsi_max', 'RSI at most', (r) => r.rsi, 'max', 1],
  ['h52_max', 'Within % of 52-week high', (r) => (r.h52 == null ? null : -r.h52), 'max', 100], ['mcap_min', 'Market value at least, Rs cr', (r) => r.mcap, 'min', 1],
  ['d1_min', 'Day change at least, %', (r) => r.d1, 'min', 100], ['vr_min', 'Volume vs 20-day average at least, ×', (r) => r.vr, 'min', 1],
  ['dl_min', 'Delivery at least, %', (r) => r.dl, 'min', 1], ['dr_min', 'Delivery vs 20-day average at least, ×', (r) => r.dr, 'min', 1],
];
const SCREENS = {
  none: ['No preset', {}], quality: ['Quality at a fair price', { roe_min: 15, de_max: 1, pe_max: 35 }], value: ['Value', { pe_max: 15, pb_max: 2 }],
  divi: ['High dividend', { dy_min: 2.5 }], mom: ['Momentum leaders', { mr_min: 80, trend: 'up' }], pull: ['Pull-back in an uptrend', { above: 'yes', rsi_max: 40 }],
  high: ['Near 52-week high', { h52_max: 3 }], growth: ['Low debt, growing', { de_max: 0.3, g_min: 15 }],
  buyers: ['Buyers stepping in (volume and delivery)', { d1_min: 1, vr_min: 1.3, dr_min: 1.15 }], deliv: ['High delivery', { dl_min: 60 }],
};
async function universeRows() {
  const [scan, fund, uni, dv] = await Promise.all([load('insights/ta_scan'), load('insights/fund').catch(() => null), load('portal/universe'), load('insights/deliv').catch(() => null)]);
  // delivery of the last session and its 20-day average, volume against its 20-day average
  const k = dv ? dv.dates.length - 1 : -1;
  const dvOf = (t) => {
    if (!dv || !dv.rows[t]) return {};
    const d = dv.rows[t], prev = d.slice(Math.max(0, k - 20), k).filter((x) => x != null), avg = prev.length >= 10 ? prev.reduce((a, x) => a + x, 0) / prev.length : null;
    return { dl: d[k], dr: d[k] != null && avg ? d[k] / avg : null, vr: dv.last && dv.last[t] ? dv.last[t][1] : null };
  };
  const LQ = liveData(), live = LQ && LQ.in && LQ.in.date > scan.date;
  const name = new Map(uni.series.map((x) => [x.t, x.n]));
  return { scan, fund, rows: scan.rows.filter((r) => r.mrank != null).map((r) => {
    const f = (fund && fund.rows[r.t]) || {}, q = live && LQ.in.rows[r.t];
    // the scan's pb is the Bollinger position; the company ratio of the same name must win
    return { ...r, ...f, ...dvOf(r.t), bbp: r.pb, pb: f.pb ?? null, n: name.get(r.t) || r.t, px: q ? q.p : r.c, d1: q && q.prev ? q.p / q.prev - 1 : r.ch1 };
  }) };
}
async function screen(root) {
  const D = getD();
  const S = { pre: 'none', f: {}, trend: 'any', above: 'any', sec: 'all', ...(D.scr || {}) };
  const save = (p) => { setD({ scr: { ...S, ...p } }); rerender(); };
  const { scan, fund, rows } = await universeRows();
  const secs = [...new Set(rows.map((r) => r.s))].sort();
  const pass = (r) => {
    for (const [k, , get, kind, sc] of FILTERS) {
      const t = S.f[k]; if (t == null || t === '') continue;
      const v = get(r); if (v == null || !isFinite(v)) return false;
      if (kind === 'min' ? v < t / sc : v > t / sc) return false;
    }
    if (S.trend !== 'any' && r.trend !== S.trend) return false;
    if (S.above !== 'any' && (S.above === 'yes') !== (r.d200 > 0)) return false;
    if (S.sec !== 'all' && r.s !== S.sec) return false;
    return true;
  };
  // a typed screen, such as pe < 20 AND roe > 15, applied on top of the boxes below
  let qTree = null, qErr = null;
  if (S.q && S.q.trim()) { try { qTree = qParse(S.q); } catch (e) { qErr = e; } }
  const hit = rows.filter((r) => pass(r) && (!qTree || qTest(qTree, r) === true));
  const qFields = qTree ? [...fieldsOf(qTree)] : [];
  for (const r of hit) for (const f of qFields) r['q_' + f] = QF[f][1](r);
  const saved = D.scrSaved || [];
  const qIn = h('textarea', { rows: 2, spellcheck: 'false', class: 'q-in', placeholder: 'For example: pe < 20 AND roe > 15 AND de < 0.5', 'aria-label': 'Screen query' });
  qIn.value = S.q || '';
  const run = () => save({ q: qIn.value.trim() });
  qIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); } });
  const nameIn = h('input', { type: 'text', placeholder: 'Name for this screen', 'aria-label': 'Name for this screen', style: { maxWidth: '220px' } });
  const saveBtn = button('Save screen', () => {
    const q = qIn.value.trim(); if (!q) return;
    try { qParse(q); } catch (e) { return run(); }
    const n = nameIn.value.trim() || q.slice(0, 40);
    setD({ scrSaved: [...saved.filter((x) => x.n !== n), { n, q }].slice(-30), scr: { ...S, q } }); rerender();
  }, 'sm');
  const chip = (label, q, del) => h('span', { class: 'q-chip' }, h('button', { type: 'button', onclick: () => save({ q }), title: q }, label),
    del ? h('button', { type: 'button', class: 'q-x', 'aria-label': 'Remove ' + label, onclick: () => { setD({ scrSaved: saved.filter((x) => x.n !== label) }); rerender(); } }, '×') : null);
  const qMsg = qErr ? h('div', { class: 'q-err' }, h('b', {}, 'This query cannot be read. '), qErr.message + '.', h('code', {}, S.q.slice(0, qErr.at) + ' ▸ ' + S.q.slice(qErr.at)))
    : qTree ? h('div', { class: 'faint' }, `${hit.length} companies pass this query and the filters below.`) : null;
  const qPanel = panel({ title: 'Write a screen', sub: 'Type conditions joined by AND and OR, with brackets; press Enter to run', span: 12 });
  qPanel.body.append(qIn, qMsg || '',
    h('div', { class: 'q-row' }, button('Run', run, 'sm primary'), button('Clear query', () => save({ q: '' }), 'sm'), nameIn, saveBtn),
    h('div', { class: 'q-chips' }, h('span', { class: 'faint' }, 'Examples: '), ...QEX.map(([l, q]) => chip(l, q))),
    saved.length ? h('div', { class: 'q-chips' }, h('span', { class: 'faint' }, 'Your saved screens: '), ...saved.map((x) => chip(x.n, x.q, true))) : '',
    h('details', { class: 'q-help' }, h('summary', {}, 'Fields you can use'),
      h('p', { class: 'faint' }, 'Percent fields are written in percent, so roe > 15 means 15%. Numbers may end in k (thousand) or lakh. Text fields are compared with text in quotes using =, != or contains, for example sector contains "Financial". Arithmetic works between fields, for example pe < growth or price > 0.95 * high52. A company without a value for a field in the query is left out.'),
      h('div', { class: 'q-fields' }, ...Object.entries(QF).map(([k, [l]]) => h('div', {}, h('code', {}, k), ' ', l)))));
  const fbox = h('div', { class: 'scr-grid' }, ...FILTERS.map(([k, l]) => {
    const i = h('input', { type: 'number', step: 'any', value: S.f[k] ?? '', placeholder: 'any', 'aria-label': l });
    i.addEventListener('change', () => { const f = { ...S.f }; if (i.value === '') delete f[k]; else f[k] = +i.value; save({ f, pre: 'none' }); });
    return h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, l)), i);
  }));
  const ctl = h('div', { class: 'plab-goal' },
    select({ label: 'Ready-made screen', options: Object.entries(SCREENS).map(([k, [l]]) => [k, l]), value: S.pre, onChange: (v) => { const p = SCREENS[v][1]; const f = {}; for (const [k, x] of Object.entries(p)) if (FILTERS.some((q) => q[0] === k)) f[k] = x; save({ pre: v, f, trend: p.trend || 'any', above: p.above || 'any' }); } }),
    seg({ label: 'Trend', options: [['any', 'Any'], ['up', 'Up'], ['mixed', 'Mixed'], ['down', 'Down']], value: S.trend, onChange: (v) => save({ trend: v, pre: 'none' }) }),
    seg({ label: 'Above 200-day average', options: [['any', 'Any'], ['yes', 'Yes'], ['no', 'No']], value: S.above, onChange: (v) => save({ above: v, pre: 'none' }) }));
  const sSel = h('select', { 'aria-label': 'Sector' }, h('option', { value: 'all' }, 'All sectors'), ...secs.map((s) => h('option', { value: s, selected: s === S.sec }, s)));
  sSel.addEventListener('change', () => save({ sec: sSel.value }));
  const reset = button('Clear all filters', () => save({ pre: 'none', f: {}, trend: 'any', above: 'any', sec: 'all', q: '' }), 'sm');
  const med = (a, k) => median(a.map((r) => r[k]));
  const k = kpis([
    { l: 'Companies passing', v: `${hit.length} of ${rows.length}`, d: 'NIFTY 500 companies' },
    { l: 'Median P/E', v: fmt(med(hit, 'pe'), 1), d: `all: ${fmt(med(rows, 'pe'), 1)}` },
    { l: 'Median ROE', v: hit.length ? pct(med(hit, 'roe'), 1) : '–', d: `all: ${pct(med(rows, 'roe'), 1)}` },
    { l: 'Median 1-year return', v: hit.length ? spct(med(hit, 'r1y'), 1) : '–', d: `all: ${spct(med(rows, 'r1y'), 1)}` },
    { l: 'Median dividend yield', v: hit.length ? pct(med(hit, 'dy'), 2) : '–', d: `all: ${pct(med(rows, 'dy'), 2)}` },
  ]);
  const P1 = (v) => (v == null ? '–' : fmt(v, 1)), PC = (v) => (v == null ? '–' : pct(v, 1)), SP = (v) => (v == null ? '–' : spct(v, 1)), cl = (v) => (v >= 0 ? 'pos' : 'neg');
  const cols = [{ key: 'n', label: 'Company' }, { key: 's', label: 'Sector' }, { key: 'px', label: 'Price', num: true, fmt: (v) => fmt(v, 2) }, { key: 'd1', label: 'Day', num: true, fmt: SP, cls: cl },
    { key: 'mcap', label: 'Value, Rs cr', num: true, fmt: (v) => (v == null ? '–' : int(v)) }, { key: 'pe', label: 'P/E', num: true, fmt: P1 }, { key: 'pb', label: 'P/B', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 2)) },
    { key: 'roe', label: 'ROE', num: true, fmt: PC }, { key: 'de', label: 'D/E', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 2)) }, { key: 'dy', label: 'Yield', num: true, fmt: (v) => (v == null ? '–' : pct(v, 2)) },
    { key: 'epsg', label: 'Profit growth', num: true, fmt: (v) => (v == null ? '–' : spct(v, 0)), cls: cl }, { key: 'r1y', label: '1 year', num: true, fmt: SP, cls: cl },
    { key: 'rsi', label: 'RSI', num: true, fmt: (v) => fmt(v, 0) }, { key: 'dl', label: 'Delivery', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 0) + '%') }, { key: 'vr', label: 'Volume ×', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 1)) }, { key: 'trend', label: 'Trend', cls: (v) => (v === 'up' ? 'pos' : v === 'down' ? 'neg' : '') }, { key: 'mrank', label: 'Mom. rank', num: true }];
  const have = { pe: 1, pb: 1, roe: 1, de: 1, dy: 1, growth: 1, r1y: 1, rsi: 1, delivery: 1, volx: 1, trend: 1, momrank: 1, price: 1, mcap: 1, sector: 1, day: 1 };
  for (const f of qFields) if (!have[f]) cols.push({ key: 'q_' + f, label: QF[f][0].replace(/, %$/, ' %'), num: QF[f][2] !== 'text', fmt: (v) => (v == null ? '–' : typeof v === 'number' ? fmt(v, Math.abs(v) >= 100 ? 0 : 2) : v) });
  const p = panel({ title: qTree ? 'Your screen: ' + S.q : SCREENS[S.pre] && S.pre !== 'none' ? SCREENS[S.pre][0] : 'Your screen', sub: `ratios: Yahoo Finance${fund ? ', ' + fund.built.slice(0, 10) : ''} · prices and technicals: close of ${scan.date}, day change delayed when the market is open · click a row to open the company`, span: 12, flush: true,
    actions: [button('Download CSV', () => downloadCSV('finzoid-screen.csv', hit.map((r) => Object.fromEntries(cols.map((c1) => [c1.label, r[c1.key]])))), 'sm')] });
  p.body.append(table({ columns: cols, rows: hit, maxHeight: 640, initialSort: ['mcap', -1], onRowClick: (r) => { location.hash = `#/stock/quote?s=${encodeURIComponent(r.t)}`; } }));
  root.append(h('div', { class: 'grid' }, qPanel.el, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, fbox, h('div', { class: 'plab-goal', style: { marginTop: '8px' } }, h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Sector')), sSel), reset)),
    h('div', { class: 's12' }, k), p.el, h('div', { class: 's12' }, read(
      'A blank box means no limit. A company with no value for a filtered ratio (for example debt to equity for banks) is left out of that screen. P/B is left blank where Yahoo\'s figure disagrees with its own P/E and ROE by more than two times, which happens for a few companies. P/E and P/B use the latest reported profit and book value; profit growth compares the latest quarter with the same quarter a year earlier.',
      'These screens use today\'s ratios only, so they cannot be back-tested honestly here: that would need the ratios exactly as they were known at each past date. A screen is a starting list for reading annual reports, not a list to buy.'))));
}

// ------------------------------------------------------------------ 6. Results calendar
async function events(root, c) {
  const [{ rows }, iv] = await Promise.all([universeRows(), load('insights/iv_latest').catch(() => null)]);
  const today = new Date(Date.now() + 19800e3).toISOString().slice(0, 10);
  const add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const up = rows.filter((r) => r.res && r.res >= today && r.res <= add(today, 60)).map((r) => {
    const o = iv && iv.rows[r.t];
    let move = null, mexp = null;
    if (o && o.term) { const t = o.term.find((x) => x[0] >= r.res); if (t) { move = t[2] / 100 * Math.sqrt(t[1] / 365); mexp = t[0]; } }
    return { ...r, days: Math.round((Date.parse(r.res) - Date.parse(today)) / 864e5), move, mexp, iv: o ? o.iv : null, ivr: o ? o.rank : null };
  }).sort((a, b) => (a.res < b.res ? -1 : 1));
  const divs = rows.filter((r) => r.div_d && r.div_d >= add(today, -90) && r.div).sort((a, b) => ((a.div_d >= today) !== (b.div_d >= today) ? (a.div_d >= today ? -1 : 1) : a.div_d >= today ? (a.div_d < b.div_d ? -1 : 1) : (a.div_d < b.div_d ? 1 : -1)));
  // companies reporting in each week
  const wk = new Map();
  for (const r of up) { const d = new Date(r.res + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); const k1 = d.toISOString().slice(0, 10); wk.set(k1, (wk.get(k1) || 0) + 1); }
  const pW = panel({ title: 'Companies reporting each week', sub: 'NIFTY 100, week starting Monday', span: 12 }), cW = chartBox(); pW.body.append(cW);
  const pU = panel({ title: 'Results in the next 60 days', sub: 'dates from Yahoo Finance; "expected" means the company has not confirmed it · implied move: the options market\'s one-standard-deviation move to the first expiry after the results', span: 12, flush: true });
  pU.body.append(table({ columns: [{ key: 'res', label: 'Date', fmt: (v, r) => v + (r.res_est ? ' (expected)' : '') }, { key: 'days', label: 'Days away', num: true }, { key: 'n', label: 'Company' }, { key: 's', label: 'Sector' },
    { key: 'move', label: 'Implied move', num: true, fmt: (v, r) => (v == null ? '–' : `±${pct(v, 1)} by ${r.mexp.slice(5)}`) }, { key: 'ivr', label: 'IV rank', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 0)) },
    { key: 'r3m', label: '3 months', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'pe', label: 'P/E', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 1)) }],
  rows: up, maxHeight: 560, onRowClick: (r) => { location.hash = `#/stock/quote?s=${encodeURIComponent(r.t)}`; } }));
  const pD = panel({ title: 'Ex-dividend dates: coming and the last 90 days', sub: 'dividend per share and the yearly rate, from Yahoo Finance · click a row for its ex-date history', span: 12, flush: true });
  pD.body.append(table({ columns: [{ key: 'div_d', label: 'Ex-date', fmt: (v) => (v >= today ? v + ' (coming)' : v) }, { key: 'n', label: 'Company' }, { key: 'div', label: 'Dividend, Rs a share', num: true, fmt: (v) => fmt(v, 2) },
    { key: 'dps', label: 'Yearly rate, Rs', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 2)) }, { key: 'dy', label: 'Yield', num: true, fmt: (v) => (v == null ? '–' : pct(v, 2)) }], rows: divs, maxHeight: 420,
    rowClass: (r) => (r.div_d >= today ? 'an-near' : ''), onRowClick: (r) => { location.hash = `#/stock/analyse?s=${encodeURIComponent(r.t)}`; } }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, kpis([
    { l: 'Reporting in the next 60 days', v: String(up.length), d: `${up.filter((r) => !r.res_est).length} dates confirmed` },
    { l: 'Next confirmed', v: (up.find((r) => !r.res_est) || {}).t || '–', d: (up.find((r) => !r.res_est) || {}).res || '' },
    { l: 'Largest implied move', v: up.some((r) => r.move) ? up.filter((r) => r.move).sort((a, b) => b.move - a.move)[0].t : '–', d: up.some((r) => r.move) ? '±' + pct(up.filter((r) => r.move).sort((a, b) => b.move - a.move)[0].move, 1) : '' },
  ])), pW.el, pU.el, pD.el, h('div', { class: 's12' }, read(
    'Indian companies must tell the exchanges about a board meeting to approve results at least two working days in advance (SEBI listing rules, regulation 29); confirmed dates appear in NSE\'s corporate announcements. The implied move covers every day up to the expiry, not only the results day, so it overstates the move expected from the results alone.'))));
  const W = [...wk.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  await draw(cW, [bars(W.map((x) => x[0]), W.map((x) => x[1]), 'Companies', c.accent, { hovertemplate: 'Week of %{x}: %{y} companies<extra></extra>' })], { showlegend: false, bargap: 0.3, xaxis: { type: 'category' }, yaxis: { title: { text: 'companies' } } });
}

// ------------------------------------------------------------------ 7. Compare
async function compare(root, c) {
  const D = getD();
  const syms = await symbols();
  const ids = (D.cmp || ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY']).filter((x) => syms.some((s) => s.id === x)).slice(0, 4);
  const per = D.cper || '3y';
  const save = (p) => { setD(p); rerender(); };
  const dl = h('datalist', { id: 'cmp-syms' }, ...syms.map((s) => h('option', { value: s.id }, `${s.name} · ${s.grp}`)));
  const inputs = [0, 1, 2, 3].map((k) => {
    const i = h('input', { type: 'search', list: 'cmp-syms', value: ids[k] || '', placeholder: k < 2 ? 'Symbol' : 'Symbol (optional)', 'aria-label': `Symbol ${k + 1}` });
    i.addEventListener('change', () => {
      const v = i.value.trim().toUpperCase(), s = syms.find((x) => x.id === v || x.id === 'US:' + v);
      const nx = ids.slice(); if (s) nx[k] = s.id; else if (!v) nx.splice(k, 1); else return;
      save({ cmp: [...new Set(nx.filter(Boolean))] });
    });
    return h('label', { class: 'ctl tech-sym' }, h('div', { class: 'ctl-l' }, h('span', {}, `Stock ${k + 1}`)), i);
  });
  const PER = { '1y': 252, '3y': 756, '5y': 1260, '10y': 2520 };
  const ctl = h('div', { class: 'plab-goal tech-ctl' }, dl, ...inputs, seg({ label: 'Period', options: Object.keys(PER).map((k) => [k, k]), value: per, onChange: (v) => save({ cper: v }) }));
  const [Bs, fund, scan, iv] = await Promise.all([Promise.all(ids.map((id) => getBars(id).then((B) => withLive(B, id)).catch(() => null))), load('insights/fund').catch(() => null), load('insights/ta_scan').catch(() => null), load('insights/iv_latest').catch(() => null)]);
  const L = ids.map((id, k) => ({ id, B: Bs[k], name: (syms.find((s) => s.id === id) || {}).name || id, col: c.c[k] })).filter((x) => x.B);
  // common start date for the period, so every line starts together
  const start = L.reduce((m, x) => { const d = x.B.D[Math.max(0, x.B.D.length - 1 - PER[per])]; return d > m ? d : m; }, '');
  const cut = (B) => { const i = B.D.findIndex((d) => d >= start); return { D: B.D.slice(i), c: B.c.slice(i) }; };
  const pC = panel({ title: 'Growth of 100', sub: `from ${start}, prices adjusted for splits, bonuses and dividends; US stocks in dollars`, span: 12 }), cC = chartBox('tall'); pC.body.append(cC);
  const pU = panel({ title: 'Fall from the previous high', span: 7 }), cU = chartBox(); pU.body.append(cU);
  // daily returns on common dates for the correlation table
  const maps = L.map((x) => { const s = cut(x.B); return new Map(s.D.map((d, i) => [d, s.c[i]])); });
  const common = [...maps[0].keys()].filter((d) => maps.every((m) => m.has(d)));
  const R = maps.map((m) => common.slice(1).map((d, i) => Math.log(m.get(d) / m.get(common[i]))));
  const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
  const pR = panel({ title: 'Correlation of daily returns', sub: `${common.length} common trading days`, span: 5, flush: true });
  pR.body.append(table({ columns: [{ key: 'n', label: '', nosort: true }, ...L.map((x, j) => ({ key: 'c' + j, label: x.id.replace('US:', ''), num: true, nosort: true, fmt: (v) => fmt(v, 2), cls: (v) => (v > 0.7 ? 'strong' : '') }))],
    rows: L.map((x, i) => Object.fromEntries([['n', x.id.replace('US:', '')], ...L.map((_, j) => ['c' + j, R[i].length > 20 ? corr(R[i], R[j]) : null])])), maxHeight: 0 }));
  // metrics table
  const met = L.map((x) => {
    const s = cut(x.B), n = s.c.length - 1, yrs = n / 252;
    const lr = []; for (let i = 1; i <= n; i++) lr.push(Math.log(s.c[i] / s.c[i - 1]));
    const vol = sd(lr) * Math.sqrt(252), cg = (s.c[n] / s.c[0]) ** (1 / yrs) - 1;
    const f = (fund && fund.rows[x.id]) || {}, sr = scan && scan.rows.find((r) => r.t === x.id), o = iv && iv.rows[x.id];
    return { cagr: cg, tot: s.c[n] / s.c[0] - 1, vol, sharpe: (cg - 0.065) / vol, mdd: maxDD(s.c), r1y: ret(x.B, 252), r3m: ret(x.B, 63), pe: f.pe, pb: f.pb, roe: f.roe, de: f.de, dy: f.dy, mcap: f.mcap, rsi: sr ? sr.rsi : T.rsi(x.B.c)[x.B.c.length - 1], trend: sr ? sr.trend : null, iv: o ? o.iv / 100 : null };
  });
  const ROWS = [['Return a year', 'cagr', (v) => spct(v, 1)], ['Total return', 'tot', (v) => spct(v, 0)], ['Volatility a year', 'vol', (v) => pct(v, 1)], ['Sharpe ratio (6.5% risk-free)', 'sharpe', (v) => fmt(v, 2)],
    ['Worst fall', 'mdd', (v) => pct(v, 1)], ['Last 3 months', 'r3m', (v) => spct(v, 1)], ['Last year', 'r1y', (v) => spct(v, 1)], ['Price to earnings', 'pe', (v) => fmt(v, 1)], ['Price to book', 'pb', (v) => fmt(v, 2)],
    ['Return on equity', 'roe', (v) => pct(v, 1)], ['Debt to equity', 'de', (v) => fmt(v, 2)], ['Dividend yield', 'dy', (v) => pct(v, 2)], ['Market value, Rs cr', 'mcap', (v) => int(v)], ['RSI', 'rsi', (v) => fmt(v, 0)], ['Trend', 'trend', (v) => v], ['Implied volatility', 'iv', (v) => pct(v, 1)]];
  const best = { cagr: 1, tot: 1, vol: -1, sharpe: 1, mdd: 1, r3m: 1, r1y: 1, roe: 1, de: -1, dy: 1 };
  const pM = panel({ title: 'Side by side', sub: `over the period from ${start}; ratios are the latest from Yahoo Finance · the best value in a row is bold`, span: 12, flush: true });
  pM.body.append(table({ columns: [{ key: 'l', label: '', nosort: true }, ...L.map((x, j) => ({ key: 'v' + j, label: x.name.length > 28 ? x.id.replace('US:', '') : x.name, num: true, nosort: true, fmt: (v, r) => (v == null || (typeof v === 'number' && !isFinite(v)) ? '–' : r.f(v)), cls: (v, r) => (r.b != null && v === r.b ? 'strong' : '') }))],
    rows: ROWS.map(([l, k, f]) => { const vals = met.map((m) => m[k]); const nums = vals.filter((v) => typeof v === 'number' && isFinite(v)); const b = best[k] && nums.length > 1 ? (best[k] > 0 ? Math.max(...nums) : Math.min(...nums)) : null; return { l, f, b, ...Object.fromEntries(vals.map((v, j) => ['v' + j, v])) }; }), maxHeight: 0 }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), pC.el, pM.el, pU.el, pR.el, h('div', { class: 's12' }, read('Past returns and risk over one period can look very different over another; try the period buttons. Correlation near 1 means the two move together and add little diversification to each other.'))));
  await draw(cC, L.map((x) => { const s = cut(x.B); return line(s.D, s.c.map((v) => 100 * v / s.c[0]), x.id.replace('US:', ''), x.col); }), { hovermode: 'x unified', yaxis: { type: 'log', title: { text: 'growth of 100 (log scale)' } }, legend: { orientation: 'h', y: -0.15 } });
  await draw(cU, L.map((x) => { const s = cut(x.B); let pk = s.c[0]; return line(s.D, s.c.map((v) => { pk = Math.max(pk, v); return v / pk - 1; }), x.id.replace('US:', ''), x.col, { line: { width: 1.2 } }); }), { hovermode: 'x unified', yaxis: { tickformat: '.0%' }, legend: { orientation: 'h', y: -0.2 } });
}
