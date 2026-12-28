// Market Today: the evening risk report and the live analytics built on top of the projects.
import { h, panel, kpis, table, chartBox, read, select, button, debounce, downloadCSV, badge } from '../lib/ui.js';
import { draw, colors, line, thin, bars, hline } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pdFmt } from '../lib/format.js';

export const meta = {
  title: 'Market Today',
  sub: 'The evening risk report, live volatility forecasts, option volatility, institutional positions and a credit early-warning list. Updated every weekday after NSE publishes.',
  tabs: [['brief', 'Risk report'], ['volfc', 'Volatility forecasts'], ['iv', 'Option volatility'], ['flows', 'FII and DII positions'], ['credit', 'Credit watch']],
};

const I = (n) => load('insights/' + n);
const sg = (v, d = 2) => (v == null ? '–' : (v > 0 ? '+' : '') + Number(v).toFixed(d));
const f2 = (v, d = 2) => (v == null ? '–' : Number(v).toFixed(d));
const tone = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const MODEL = { ewma: 'EWMA (RiskMetrics)', garch: 'GARCH(1,1)', har: 'HAR (Corsi)', rough: 'Rough (RFSV)' };

export async function render(root, tab, params = {}) {
  return { brief, volfc, iv, flows, credit }[tab](root, params);
}

// ------------------------------------------------------------------ today so far (delayed prices, before the evening report)
async function todaySoFar(briefDate) {
  const L = await import('../lib/live.js');
  await L.ready();
  const Q = L.liveData();
  if (!Q || !Q.in || !Q.in.date || Q.in.date <= briefDate) return null;
  const uni = await load('portal/universe');
  const q = (id) => L.quote(id), ch = (x) => (x && x.prev ? x.p / x.prev - 1 : null);
  const stocks = uni.series.filter((u) => u.g === 'NIFTY 100' || u.g === 'NIFTY 500').map((u) => ({ ...u, q: q(u.t) })).filter((u) => u.q && u.q.prev && u.q.date === Q.in.date);
  const big = stocks.filter((u) => u.g === 'NIFTY 100').map((u) => ({ t: u.t, n: u.n, p: u.q.p, c: ch(u.q) })).sort((a, b) => b.c - a.c);
  const up = stocks.filter((u) => ch(u.q) > 0).length, dn = stocks.filter((u) => ch(u.q) < 0).length;
  const nf = q('NIFTY50'), bk = q('BANKNIFTY'), vx = q('INDIAVIX');
  const open = L.isOpen('in');
  const isToday = Q.in.date === new Date(Date.now() + 19800e3).toISOString().slice(0, 10);
  const dname = `${+Q.in.date.slice(8)} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+Q.in.date.slice(5, 7) - 1]}`;
  const p = panel({ title: open ? 'Today so far' : isToday ? 'Today at the close' : `${dname} at the close`, sub: `delayed prices, last at ${nf ? L.timeLabel(nf.ts, 'in') : '–'} · the full evening report follows after NSE publishes`, span: 12, cls: 'today-live' });
  const pc = (v) => (v == null ? '–' : (v > 0 ? '+' : '') + (v * 100).toFixed(2) + '%');
  p.body.append(kpis([
    nf ? { l: 'NIFTY 50', v: nf.p.toLocaleString('en-IN', { maximumFractionDigits: 2 }), d: pc(ch(nf)), tone: tone(ch(nf)) } : null,
    bk ? { l: 'Bank Nifty', v: bk.p.toLocaleString('en-IN', { maximumFractionDigits: 2 }), d: pc(ch(bk)), tone: tone(ch(bk)) } : null,
    vx ? { l: 'India VIX', v: vx.p.toFixed(2), d: pc(ch(vx)), tone: tone(-ch(vx)) } : null,
    { l: 'NIFTY 500 breadth', v: `${up} / ${dn}`, d: 'shares up / down', tone: up >= dn ? 'pos' : 'neg' },
  ].filter(Boolean)));
  const row = (x) => ({ t: x.t, n: x.n, p: x.p, c: x.c });
  const cols = [{ key: 't', label: 'Ticker' }, { key: 'n', label: 'Name' }, { key: 'p', label: 'Price', num: true, fmt: (v) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }, { key: 'c', label: 'Change', num: true, fmt: pc, cls: (v) => (v >= 0 ? 'pos' : 'neg') }];
  const open1 = (r) => { location.hash = '#/stock/quote?s=' + encodeURIComponent(r.t); };
  // average move of the NIFTY 500 stocks in each sector
  const sec = new Map();
  stocks.forEach((u) => { const v = ch(u.q); if (v == null || !u.s) return; const g = sec.get(u.s) || []; g.push(v); sec.set(u.s, g); });
  const srows = [...sec.entries()].filter(([, v]) => v.length >= 5).map(([n, v]) => ({ n, c: v.reduce((a, x) => a + x, 0) / v.length, k: v.length, up: v.filter((x) => x > 0).length })).sort((a, b) => b.c - a.c);
  if (srows.length >= 6) p.body.append(h('div', { class: 'today-sec' }, h('h4', {}, 'Sectors today · average move of their NIFTY 500 stocks'),
    h('div', { class: 'today-sec-g' }, ...srows.map((r) => h('div', { class: 'ts ' + (r.c >= 0 ? 'pos' : 'neg'), title: `${r.up} of ${r.k} stocks up` },
      h('span', { class: 'n' }, r.n), h('span', { class: 'v num' }, pc(r.c)), h('i', { style: { width: `${Math.min(100, Math.abs(r.c) / 0.03 * 100)}%` } }))))));
  p.body.append(h('div', { class: 'today-live-g' },
    h('div', {}, h('h4', {}, 'Rising most · NIFTY 100'), table({ columns: cols, rows: big.slice(0, 6).map(row), maxHeight: 0, onRowClick: open1 })),
    h('div', {}, h('h4', {}, 'Falling most · NIFTY 100'), table({ columns: cols, rows: big.slice(-6).reverse().map(row), maxHeight: 0, onRowClick: open1 }))));
  return p.el;
}

// ------------------------------------------------------------------ risk report
async function brief(root) {
  const B = await I('brief');
  const c = colors();
  const k = kpis([
    { l: 'NIFTY 50', v: Number(B.nifty.close).toLocaleString('en-IN'), d: `${sg(B.nifty.ret)}% on ${B.date.slice(8, 10)}/${B.date.slice(5, 7)} · ${sg(B.nifty.ret21)}% in a month`, tone: tone(B.nifty.ret) },
    { l: '1-day VaR 99%', v: f2(B.var.fhs99) + '%', d: `ES ${f2(B.var.fhs_es99)}% · filtered history`, tip: 'Loss not exceeded on 99 of 100 days, from filtered historical simulation on 500 days with EWMA volatility.' },
    { l: 'India VIX', v: f2(B.vol.vix), d: `${sg(B.vol.vix_chg)} · above ${f2(B.vol.vix_pct, 0)}% of the year` },
    { l: 'NIFTY ATM IV', v: f2(B.vol.atm_iv, 1) + '%', d: `realised 20d ${f2(B.vol.rv20, 1)}%` },
    { l: 'Put-call ratio (OI)', v: f2(B.opt.pcr, 2), d: `max pain ${Number(B.opt.maxpain || 0).toLocaleString('en-IN')}` },
    { l: 'Breadth', v: `${B.breadth.adv} / ${B.breadth.dec}`, d: 'shares up / down', tone: B.breadth.adv >= B.breadth.dec ? 'pos' : 'neg' },
  ]);
  const head = panel({ title: `Evening summary · close of ${B.date}`, sub: `Market regime: ${B.regime}`, badge: 'live', span: 12,
    actions: [button('Print or save as PDF', () => window.print(), 'sm')] });
  head.body.append(h('ul', { class: 'brief-list' }, ...B.highlights.map((x) => h('li', {}, x))));
  const mv = (rows, title) => {
    const p = panel({ title, span: 4, flush: true });
    p.body.append(table({ columns: [{ key: 0, label: 'Ticker' }, { key: 1, label: 'Name' }, { key: 2, label: 'Change', num: true, fmt: (v) => sg(v) + '%', cls: tone }],
      rows: rows.map((r) => ({ 0: r[0], 1: r[1], 2: r[2] })), maxHeight: 0, onRowClick: (r) => { location.hash = `#/stock/quote?s=${encodeURIComponent(r[0])}`; } }));
    return p.el;
  };
  const pS = panel({ title: 'Sectors today', sub: 'Average move of NIFTY 100 stocks in each sector', span: 4 });
  const cS = chartBox('tall'); pS.body.append(cS);
  const pF = panel({ title: 'Positions and credit', span: 6 });
  pF.body.append(read(
    B.fii ? `FIIs hold <b>${B.fii.long_pct}%</b> of their index futures contracts long (NSE participant data, ${B.fii.date}). Net: <b>${Number(B.fii.net).toLocaleString('en-IN')}</b> contracts${B.fii.chg5 != null ? `, ${sg(B.fii.chg5, 1)} points in a week` : ''}. <a href="#/today/flows">More</a>` : 'Participant data not available today.',
    B.credit_flags.length ? `Credit early warning: <b>${B.credit_flags.map((x) => x[0]).join(', ')}</b> trip a rule from the credit project. <a href="#/today/credit">See the list</a>` : 'No company in the credit watchlist trips an early-warning rule today.',
    B.tone ? `News tone today: <b>${f2(B.tone[1])}</b> across ${B.tone[2]} headlines (−1 negative to +1 positive). <a href="#/news/feed">Headlines</a>` : ''));
  const pV = panel({ title: 'Volatility tomorrow', span: 6 });
  pV.body.append(read(B.vol.fc_next ? `Next-day NIFTY volatility forecasts (annualised): ${Object.entries(B.vol.fc_next).map(([m, v]) => `${MODEL[m]} <b>${f2(v, 1)}%</b>`).join(' · ')}. <a href="#/today/volfc">Track record</a>` : 'Forecasts not available.',
    `VaR backtest: over the last 250 days NIFTY fell more than its plain historical 99% VaR on <b>${B.var.breaches250}</b> days. About 2.5 are expected.`));
  // US overnight: last US close of the big ETFs and the largest moves among 40 large caps
  const pU = panel({ title: 'US overnight', sub: 'Last US close', span: 12, flush: true });
  load('us/index').then((U) => {
    const ch = (r) => (r.p ? r.c / r.p - 1 : null);
    const etf = U.rows.filter((r) => r.s === 'ETF'), st = U.rows.filter((r) => r.s !== 'ETF').map((r) => ({ ...r, ch: ch(r) })).sort((a, b) => b.ch - a.ch);
    const cell = (r) => h('div', { class: 'us-c' }, h('b', {}, r.t), h('span', {}, r.n), h('span', { class: (ch(r) >= 0 ? 'pos' : 'neg') }, `${r.c.toLocaleString('en-US')} · ${ch(r) >= 0 ? '+' : ''}${(ch(r) * 100).toFixed(2)}%`));
    pU.el.querySelector('.sub').textContent = `Close of ${U.date} in New York`;
    pU.body.append(h('div', { class: 'us-g' }, ...etf.map(cell)), h('div', { class: 'us-g' }, ...st.slice(0, 3).map(cell), ...st.slice(-3).reverse().map(cell)),
      h('div', { class: 'read', style: { margin: '0 14px 12px' } }, h('p', { html: 'Top row: index, gold and bond ETFs. Bottom row: the three biggest gainers and losers among 40 US large caps. <a href="#/paper/trade?m=us">Paper-trade US stocks</a>.' })));
  }).catch(() => pU.el.remove());
  const pLive = await todaySoFar(B.date);
  root.append(h('div', { class: 'grid' }, pLive, pLive ? h('div', { class: 's12 today-sep' }, `From the evening report of ${B.date.slice(8, 10)}/${B.date.slice(5, 7)}`) : null, h('div', { class: 's12' }, k), head.el, mv(B.gainers, 'Top NIFTY 100 gainers'), mv(B.losers, 'Top NIFTY 100 losers'), pS.el, pF.el, pV.el, pU.el,
    h('div', { class: 's12' }, read(`Built ${B.built.replace('T', ' ')}. Sources: NSE bhavcopies and participant-wise open interest, Yahoo Finance prices, public news feeds. For study only, not investment advice.`))));
  const s = B.sectors.slice().reverse();
  draw(cS, [bars(s.map((x) => x[1]), s.map((x) => x[0]), 'Change', s.map((x) => (x[1] >= 0 ? c.pos : c.neg)), { orientation: 'h', text: s.map((x) => x[2] + (x[2] === 1 ? ' stock' : ' stocks')), textposition: 'outside', cliponaxis: false, textfont: { size: 10 }, hovertemplate: '%{y}: %{x:.2f}% (%{text})<extra></extra>' })],
    { xaxis: { title: { text: 'Change today (%)' }, range: (() => { const lo = Math.min(0, ...s.map((x) => x[1])), hi = Math.max(0, ...s.map((x) => x[1])), sp = Math.max(hi - lo, 0.5); return [lo - 0.35 * sp - (lo < 0 ? 0.25 : 0.05), hi + 0.35 * sp + 0.25]; })() }, margin: { l: 175 }, yaxis: { tickfont: { size: 10.5 } }, showlegend: false });
}

// ------------------------------------------------------------------ volatility forecasts
async function volfc(root, params) {
  const [V, L] = await Promise.all([I('volfc'), I('volfc_ledger')]);
  const c = colors();
  const st = { t: params.t === 'BANKNIFTY' ? 'BANKNIFTY' : 'NIFTY50' };
  const k = kpis([]);
  const sel = select({ label: 'Index', options: [['NIFTY50', 'NIFTY 50'], ['BANKNIFTY', 'NIFTY Bank']], value: st.t, onChange: (v) => { st.t = v; upd(); } });
  const pC = panel({ title: 'Forecast vs realised volatility', sub: 'Each forecast was made at the previous close with data up to that day only', badge: 'live', span: 12 });
  const cC = chartBox('tall'); pC.body.append(h('div', { class: 'controls row' }, sel), cC);
  const pS = panel({ title: 'Scoreboard', sub: 'Lower QLIKE and RMSE are better', span: 7, flush: true });
  const pL = panel({ title: 'Live record', sub: 'Every forecast as it was published, scored the next trading day', span: 5, flush: true });
  const note = read(
    '<b>What is forecast:</b> tomorrow\'s daily variance of the index, measured by the Garman–Klass range estimator plus the overnight gap, shown as annualised volatility. Range-based measures are far less noisy than one squared return.',
    '<b>Models:</b> EWMA with λ = 0.94 (RiskMetrics 1996); GARCH(1,1) by maximum likelihood (Bollerslev 1986); HAR on log variance with daily, weekly and monthly terms (Corsi 2009); and the rough-volatility predictor of Gatheral, Jaisson and Rosenbaum (2018), which weights past log variance with a power-law kernel set by the roughness H. All are refitted every 21 days on the previous 1,000 days.',
    '<b>Scoring:</b> QLIKE loss (Patton 2011), which ranks models correctly even when the volatility measure is noisy. The Diebold–Mariano test (1995, Newey–West, 5 lags) asks whether each model beats EWMA by more than luck. A p-value above 0.05 means the gain is not yet statistically reliable.',
    'This page extends the rough volatility research project: the paper tests rough models on 5-minute data; here the same idea runs every evening on daily data, in public, so the track record cannot be chosen after the fact. Implementation: Sumukha K Nayak.');
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pC.el, pS.el, pL.el, h('div', { class: 's12' }, note)));
  function upd() {
    const X = V.idx[st.t];
    const best = Object.entries(X.score).sort((a, b) => a[1].qlike - b[1].qlike)[0][0];
    k.update([
      ...Object.keys(MODEL).map((m) => ({ l: MODEL[m] + ' · next day', v: f2(X.next[m], 1) + '%', d: m === best ? 'best QLIKE so far' : `QLIKE ${f2(X.score[m].qlike, 3)}`, tone: m === best ? 'pos' : '' })),
      { l: 'Roughness H', v: f2(X.H, 3), d: 'daily data, before noise correction' },
    ]);
    const cols = [c.c[0], c.c[1], c.c[2], c.accent];
    draw(cC, [thin(X.d, X.act, 'Realised', c.faint, { line: { color: c.faint, width: 1 } }),
      ...Object.keys(MODEL).map((m, i) => line(X.d, X[m], MODEL[m], cols[i], { line: { color: cols[i], width: m === 'rough' ? 2.2 : 1.4 } }))],
    { yaxis: { title: { text: 'Annualised volatility (%)' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 } });
    pS.body.innerHTML = '';
    pS.body.append(table({
      columns: [{ key: 'm', label: 'Model' }, { key: 'qlike', label: 'QLIKE', num: true, fmt: (v) => f2(v, 4) }, { key: 'rmse', label: 'RMSE (vol pts)', num: true, fmt: (v) => f2(v, 2) },
        { key: 'gain', label: 'Gain vs EWMA', num: true, fmt: (v) => (v == null ? 'base' : sg(v, 1) + '%'), cls: tone }, { key: 'dm_t', label: 'DM t', num: true, fmt: (v) => (v == null ? '–' : f2(v, 2)) },
        { key: 'dm_p', label: 'p-value', num: true, fmt: (v) => (v == null ? '–' : f2(v, 3)), cls: (v) => (v != null && v < 0.05 ? 'pos' : '') }],
      rows: Object.entries(X.score).map(([m, s]) => ({ m: MODEL[m], ...s })), maxHeight: 0, initialSort: ['qlike', 1] }),
    h('div', { class: 'sub', style: { padding: '8px 12px' } }, `Out of sample: ${X.n_eval} trading days from ${X.eval_from}.`));
    const rows = L.rows.filter((r) => r.t === st.t).slice().reverse();
    pL.body.innerHTML = '';
    pL.body.append(rows.length ? table({
      columns: [{ key: 'made', label: 'Made at close of' }, { key: 'rough', label: 'Rough', num: true, fmt: (v) => f2(v, 1) }, { key: 'har', label: 'HAR', num: true, fmt: (v) => f2(v, 1) },
        { key: 'ewma', label: 'EWMA', num: true, fmt: (v) => f2(v, 1) }, { key: 'act', label: 'Realised', num: true, fmt: (v) => (v == null ? 'next day' : f2(v, 1)) }],
      rows: rows.map((r) => ({ made: r.made, act: r.act, ...r.fc })), maxHeight: 300 }) : read('The first live forecast appears after the next evening update.'),
    h('div', { class: 'sub', style: { padding: '8px 12px' } }, `Live since ${rows.length ? rows[rows.length - 1].made : '–'}. Entries are added once and never changed.`));
  }
  upd();
}

// ------------------------------------------------------------------ option volatility
const IDX = ['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'NIFTYNXT50'];
async function iv(root, params) {
  const [Lt, H] = await Promise.all([I('iv_latest'), I('iv_hist')]);
  const c = colors();
  const all = Object.entries(Lt.rows).map(([s, r]) => ({ s, ...r, chg5: r.iv5 != null ? r.iv - r.iv5 : null, idx: IDX.includes(s) }));
  const st = { sym: params.s && Lt.rows[params.s] ? params.s : 'NIFTY', q: '' };
  const pD = panel({ title: 'Selected underlying', badge: 'live', span: 12 });
  const k = kpis([]);
  const c1 = chartBox(), c2 = chartBox(), c3 = chartBox();
  pD.body.append(k, h('div', { class: 'grid', style: { marginTop: '12px' } },
    h('div', { class: 's6' }, h('div', { class: 'sub' }, 'ATM implied volatility, past year (%)'), c1),
    h('div', { class: 's6' }, h('div', { class: 'sub' }, 'Term structure today: ATM IV by expiry (%)'), c2),
    h('div', { class: 's12' }, h('div', { class: 'sub' }, 'Skew: IV of the 95% put minus IV of the 105% call (vol points). Higher means crash protection is dearer.'), c3)));
  const pT = panel({ title: `All F&O underlyings · ${Lt.date}`, sub: 'Click a row to see it above', span: 12, flush: true,
    actions: [button('CSV', () => downloadCSV(`finzoid_iv_${Lt.date}.csv`, all.map((r) => [r.s, r.S, r.iv, r.rank, r.pct, r.skew, r.rv20, r.vrp, r.chg5]), ['symbol', 'spot', 'atm_iv', 'iv_rank', 'iv_percentile', 'skew_95_105', 'realised_vol_20d', 'iv_minus_rv', 'iv_change_5d']), 'sm')] });
  const q = h('input', { type: 'search', placeholder: 'Filter, e.g. HDFC', 'aria-label': 'Filter' });
  const tbox = h('div');
  pT.body.append(h('div', { class: 'wl-bar' }, q), tbox);
  const note = read('<b>IV rank</b> places today\'s at-the-money implied volatility between its lowest (0) and highest (100) level of the past year. <b>IV percentile</b> is the share of past-year days with lower IV. <b>IV − RV</b> compares the volatility options charge with the 20-day volatility the stock actually had; a positive gap is the premium option sellers earn on average. ATM IV is the median Black–Scholes IV of traded out-of-the-money options near spot at the expiry closest to 30 days, from NSE closing prices.');
  root.append(h('div', { class: 'grid' }, pD.el, pT.el, h('div', { class: 's12' }, note)));
  const tb = table({
    columns: [{ key: 's', label: 'Underlying' }, { key: 'S', label: 'Spot', num: true, fmt: (v) => Number(v).toLocaleString('en-IN') }, { key: 'iv', label: 'ATM IV %', num: true, fmt: (v) => f2(v, 1) },
      { key: 'chg5', label: '5-day change', num: true, fmt: (v) => sg(v, 1), cls: tone }, { key: 'rank', label: 'IV rank', num: true, fmt: (v) => f2(v, 0) }, { key: 'pct', label: 'IV percentile', num: true, fmt: (v) => f2(v, 0) },
      { key: 'rv20', label: 'Realised 20d %', num: true, fmt: (v) => f2(v, 1) }, { key: 'vrp', label: 'IV − RV', num: true, fmt: (v) => sg(v, 1), cls: tone }, { key: 'skew', label: 'Skew', num: true, fmt: (v) => f2(v, 1) }],
    rows: all, maxHeight: 520, initialSort: ['pct', -1], onRowClick: (r) => { st.sym = r.s; detail(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  });
  tbox.append(tb);
  q.addEventListener('input', debounce(() => { const s = q.value.trim().toUpperCase(); tb.update(all.filter((r) => r.s.includes(s))); }, 80));
  function detail() {
    const r = Lt.rows[st.sym]; const hs = H.s[st.sym] || {};
    const ds = Object.keys(hs).sort();
    pD.el.querySelector('h3').textContent = `${st.sym} · option volatility`;
    k.update([
      { l: 'ATM IV', v: f2(r.iv, 1) + '%', d: `range ${f2(r.lo, 1)} to ${f2(r.hi, 1)}% in ${r.n} days` },
      { l: 'IV rank', v: f2(r.rank, 0), d: '0 = year low, 100 = year high' },
      { l: 'IV percentile', v: f2(r.pct, 0) + '%', d: 'days with lower IV' },
      { l: 'Realised vol (20d)', v: f2(r.rv20, 1) + '%', d: `IV − RV ${sg(r.vrp, 1)} pts`, tone: tone(r.vrp) },
      { l: 'Skew 95/105', v: f2(r.skew, 1), d: 'vol points' },
    ]);
    draw(c1, [line(ds, ds.map((d) => hs[d][1]), 'ATM IV', c.accent)], { yaxis: { title: { text: 'IV (%)' } }, showlegend: false, shapes: [hline(r.iv, c.faint)] });
    draw(c2, [line(r.term.map((x) => x[1]), r.term.map((x) => x[2]), 'ATM IV', c.c[0], { mode: 'lines+markers', text: r.term.map((x) => x[0]), hovertemplate: '%{text}: %{y:.1f}%<extra></extra>' })],
      { xaxis: { title: { text: 'Days to expiry' } }, yaxis: { title: { text: 'IV (%)' } }, showlegend: false });
    draw(c3, [bars(ds, ds.map((d) => hs[d][2]), 'Skew', c.c[2])], { yaxis: { title: { text: 'Vol points' } }, showlegend: false });
  }
  detail();
}

// ------------------------------------------------------------------ participant positions
async function flows(root) {
  const F = await I('flows');
  const c = colors();
  const P = ['FII', 'DII', 'Pro', 'Client'];
  const st = { p: 'FII' };
  const n = F.d.length - 1;
  const ratio = (p, i) => F.p[p].fil[i] / (F.p[p].fil[i] + F.p[p].fis[i]) * 100;
  const k = kpis(P.map((p) => ({ l: `${p} index futures long`, v: f2(ratio(p, n), 1) + '%', d: `${sg(ratio(p, n) - ratio(p, Math.max(0, n - 5)), 1)} pts in a week`, tone: tone(ratio(p, n) - 50) })));
  const sel = select({ label: 'Participant', options: P, value: st.p, onChange: (v) => { st.p = v; upd(); } });
  const p1 = panel({ title: 'Share of index futures held long', sub: `${F.d[0]} to ${F.d[n]}`, badge: 'live', span: 12 });
  const c1 = chartBox(); p1.body.append(h('div', { class: 'controls row' }, sel), c1);
  const p2 = panel({ title: 'Net index options (contracts)', sub: 'Long minus short, calls and puts', span: 12 });
  const c2 = chartBox(); p2.body.append(c2);
  const pT = panel({ title: `All participants · ${F.d[n]}`, span: 12, flush: true });
  pT.body.append(table({
    columns: [{ key: 'p', label: 'Participant' }, { key: 'fl', label: 'Index fut long', num: true, fmt: (v) => v.toLocaleString('en-IN') }, { key: 'fs', label: 'Index fut short', num: true, fmt: (v) => v.toLocaleString('en-IN') },
      { key: 'nc', label: 'Net calls', num: true, fmt: (v) => v.toLocaleString('en-IN'), cls: tone }, { key: 'np', label: 'Net puts', num: true, fmt: (v) => v.toLocaleString('en-IN'), cls: tone },
      { key: 'sf', label: 'Stock fut net', num: true, fmt: (v) => v.toLocaleString('en-IN'), cls: tone }],
    rows: P.map((p) => { const x = F.p[p]; return { p, fl: x.fil[n], fs: x.fis[n], nc: x.icl[n] - x.ics[n], np: x.ipl[n] - x.ips[n], sf: x.fsl[n] - x.fss[n] }; }), maxHeight: 0 }));
  const note = read('NSE publishes each evening how many open F&amp;O contracts are held by foreign investors (FII), domestic institutions (DII), proprietary traders (Pro) and everyone else (Client). Every long contract has a short on the other side, so the four groups always net to zero. Desks watch the FII long share in index futures as a sentiment gauge: a low share means FIIs are mostly short or hedged. Long positions in puts are protection; short calls and puts are mostly option selling.');
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), p1.el, p2.el, pT.el, h('div', { class: 's12' }, note)));
  function upd() {
    const x = F.p[st.p];
    draw(c1, [line(F.d, F.d.map((_, i) => ratio(st.p, i)), st.p, c.accent)], { yaxis: { title: { text: 'Long share (%)' } }, showlegend: false, shapes: [hline(50, c.faint)] });
    draw(c2, [line(F.d, x.icl.map((v, i) => v - x.ics[i]), 'Net calls', c.c[0]), line(F.d, x.ipl.map((v, i) => v - x.ips[i]), 'Net puts', c.c[1])],
      { yaxis: { title: { text: 'Contracts' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 }, shapes: [hline(0, c.faint)] });
  }
  upd();
}

// ------------------------------------------------------------------ credit early warning
async function credit(root) {
  const W = await I('credit_watch');
  const c = colors();
  const rows = W.rows;
  const up = rows.filter((r) => r.flag_up), hi = rows.filter((r) => r.flag_hi);
  const k = kpis([
    { l: 'Companies tracked', v: String(rows.length), d: `close of ${W.date}` },
    { l: 'PD up 2.5x in 6 months', v: String(up.length), d: up.slice(0, 4).map((r) => r.s).join(', ') || 'none', tone: up.length ? 'neg' : 'pos' },
    { l: 'PD above 3%', v: String(hi.length), d: hi.slice(0, 4).map((r) => r.s).join(', ') || 'none', tone: hi.length ? 'neg' : 'pos' },
    { l: 'Median PD now', v: pdFmt(rows.map((r) => r.pd).sort((a, b) => a - b)[Math.floor(rows.length / 2)]) },
  ]);
  const p1 = panel({ title: 'Biggest rises in default probability over 6 months', badge: 'ext', span: 12 });
  const c1 = chartBox(); p1.body.append(c1);
  const pT = panel({ title: 'All companies', sub: 'Sorted by PD change; click for its full history', span: 12, flush: true,
    actions: [button('CSV', () => downloadCSV(`finzoid_credit_watch_${W.date}.csv`, rows.map((r) => [r.s, r.n, r.sec, r.dd, r.pd, r.pd1m, r.pd6m, r.ratio6m, r.flag_up, r.flag_hi]), ['symbol', 'name', 'sector', 'distance_to_default', 'pd_now', 'pd_1m_ago', 'pd_6m_ago', 'pd_ratio_6m', 'flag_pd_up_2_5x', 'flag_pd_above_3pct']), 'sm')] });
  pT.body.append(table({
    columns: [{ key: 's', label: 'Symbol' }, { key: 'n', label: 'Company' }, { key: 'sec', label: 'Sector' }, { key: 'dd', label: 'Distance to default', num: true, fmt: (v) => f2(v, 2) },
      { key: 'pd', label: 'PD now', num: true, fmt: pdFmt }, { key: 'pd1m', label: '1 month ago', num: true, fmt: pdFmt }, { key: 'pd6m', label: '6 months ago', num: true, fmt: pdFmt },
      { key: 'ratio6m', label: 'Change', num: true, fmt: (v) => f2(v, 2) + 'x', cls: (v, r) => (r.flag_up ? 'neg' : v < 1 ? 'pos' : '') },
      { key: 'flag', label: 'Rule tripped', fmt: (v, r) => [r.flag_up ? 'PD up 2.5x' : '', r.flag_hi ? 'PD > 3%' : ''].filter(Boolean).join(', ') || '–' }],
    rows: rows.map((r) => ({ ...r, flag: '' })), maxHeight: 520, onRowClick: (r) => { location.hash = `#/credit/firm?s=${r.s}`; } }));
  const note = read(
    'This extends the credit risk project from a monthly study into a daily monitor. For each company the Merton model is solved every trading day: equity value moves with the share price, equity volatility is the past year of daily returns, and debt comes from the latest annual balance sheet used in the project. Distance to default becomes a PD through the project\'s calibrated logistic mapping.',
    'The two rules are the ones tested in the project six months before default: <b>PD up 2.5 times</b> (here only once PD is at least 0.5%, so moves near the 0.03% floor are ignored) caught 6 of 12 defaulters and <b>PD above 3%</b> caught 10 of 12, each with about 4.5% false alarms among healthy firms. A flag is a reason to look closer, not a prediction.',
    `${W.note} Weak point: debt changes only once a year here, so a fast rise in borrowing is missed until the next balance sheet.`);
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), p1.el, pT.el, h('div', { class: 's12' }, note)));
  const top = rows.slice(0, 15).reverse();
  draw(c1, [bars(top.map((r) => r.ratio6m), top.map((r) => r.s), 'PD change', top.map((r) => (r.flag_up ? c.neg : c.c[0])), { orientation: 'h', hovertemplate: '%{y}: %{x:.2f}x<extra></extra>' }), { type: 'scatter', mode: 'lines', x: [2.5, 2.5], y: [top[0].s, top[top.length - 1].s], line: { color: c.faint, dash: 'dot', width: 1 }, hoverinfo: 'skip' }],
    { xaxis: { title: { text: 'PD now ÷ PD 6 months ago' } }, margin: { l: 90 }, showlegend: false });
}
