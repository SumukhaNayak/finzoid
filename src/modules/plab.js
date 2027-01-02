// Portfolio Lab: build a custom mix of stocks, indices, gold and mutual funds, then run every FinZoid model on it.
import { h, panel, kpis, table, button, read, chartBox, seg, numInput, downloadCSV, debounce } from '../lib/ui.js';
import { draw, colors, line, bars, dots, hline, vline, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, spct, rs, fmt, pval } from '../lib/format.js';
import { getMe, setMe } from '../lib/store.js';
import * as E from '../lib/pengine.js';
import { signals as sigTab } from './plab_signals.js';
import { outlookTab, decisionsTab } from './plab_outlook.js';
import { full, ROWS, fmtMetric, monthly, episodes } from '../lib/metrics.js';
import { collect } from '../lib/preport.js';
import { saveBlob } from '../lib/native.js';
import { portLiq } from '../lib/pliq.js';
import { downTab, scoreTab } from './plab_down.js';
import { divTab } from './plab_div.js';

export const meta = {
  title: 'Portfolio Lab',
  sub: 'Build your own mix of stocks, indices, gold and mutual funds, then run every FinZoid model on it.',
  tabs: [['build', 'Build'], ['perf', 'Performance'], ['score', 'Score'], ['signals', 'Signals'], ['sbt', 'Signal backtest'], ['outlook', 'Outlook'], ['actions', 'Decisions'], ['risk', 'Risk and VaR'], ['down', 'Downside'], ['liq', 'Liquidity'], ['climate', 'Climate'], ['stress', 'Stress tests'], ['vol', 'Volatility forecast'],
    ['opt', 'Optimise'], ['rebal', 'Rebalance planner'], ['sip', 'SIP backtest'], ['goal', 'Goal planner'], ['intel', 'Holdings check'], ['report', 'Report (PDF)']],
};

const DEFAULT = { h: [{ id: 'HDFCBANK', w: 20 }, { id: 'RELIANCE', w: 15 }, { id: 'INFY', w: 15 }, { id: 'GOLDBEES', w: 15 }, { id: 'MF:118632', w: 35 }], from: '3y', value: 1000000 };
const PRESETS = [
  ['Starter mix', DEFAULT.h],
  ['NIFTY heavyweights', [{ id: 'HDFCBANK', w: 13 }, { id: 'RELIANCE', w: 10 }, { id: 'ICICIBANK', w: 9 }, { id: 'INFY', w: 6 }, { id: 'BHARTIARTL', w: 5 }, { id: 'LT', w: 4 }, { id: 'ITC', w: 4 }, { id: 'TCS', w: 4 }]],
  ['60/40 equity and gold', [{ id: 'NIFTY50', w: 60 }, { id: 'GOLDBEES', w: 40 }]],
  ['Banks only', [{ id: 'HDFCBANK', w: 25 }, { id: 'ICICIBANK', w: 25 }, { id: 'SBIN', w: 20 }, { id: 'AXISBANK', w: 15 }, { id: 'KOTAKBANK', w: 15 }]],
  ['India plus US', [{ id: 'NIFTY50', w: 50 }, { id: 'US:SPY', w: 25 }, { id: 'US:QQQ', w: 10 }, { id: 'GOLDBEES', w: 15 }]],
  ['IT and pharma', [{ id: 'INFY', w: 20 }, { id: 'TCS', w: 20 }, { id: 'HCLTECH', w: 10 }, { id: 'SUNPHARMA', w: 20 }, { id: 'CIPLA', w: 15 }, { id: 'DRREDDY', w: 15 }]],
];
const WIN = [['1y', '1 year'], ['3y', '3 years'], ['5y', '5 years'], ['max', 'Since 2015']];

const getLab = () => { const l = getMe().lab; return l && Array.isArray(l.h) ? { ...DEFAULT, ...l } : { ...DEFAULT }; };
const setLab = (patch) => setMe({ lab: { ...getLab(), ...patch } });

let cache = { key: null, p: null };
async function prep() {
  const lab = getLab();
  const key = JSON.stringify([lab.h, lab.from]);
  if (cache.key === key) return cache.p;
  cache = { key, p: (async () => {
    const M = await E.meta();
    const hs = lab.h.filter((x) => M.byId.has(x.id) && x.w > 0);
    if (!hs.length) return { M, empty: true };
    const tot = hs.reduce((a, x) => a + x.w, 0);
    const w = hs.map((x) => x.w / tot), ids = hs.map((x) => x.id);
    const back = { '1y': 253, '3y': 757, '5y': 1261, max: M.cal.length }[lab.from] || 757;
    const start = M.cal[Math.max(0, M.cal.length - back)];
    const A = await E.align(ids, start);
    if (A.dates.length < 60) return { M, hs, ids, w, short: true, A };
    const r = E.portRets(A.R, w), rb = A.bench.R;
    const st = E.stats(r, rb);
    const per = ids.map((id, i) => ({ id, ...E.stats(A.R[i], rb) }));
    return { M, hs, ids, w, A, r, rb, st, per, lab, names: ids.map((id) => M.byId.get(id).name) };
  })() };
  return cache.p;
}

export async function render(root, tab, params = {}) {
  if (params.p) {
    const hsh = params.p.split(',').map((s) => { const k = s.lastIndexOf('~'); return { id: s.slice(0, k), w: +s.slice(k + 1) }; }).filter((x) => x.id && x.w > 0);
    if (hsh.length) setLab({ h: hsh });
    history.replaceState(null, '', location.pathname + location.search + '#/plab/' + (tab || 'build'));
  }
  await mergeOldTracker();
  const c = colors();
  const P = await prep();
  root.append(strip(P, tab));
  if (tab !== 'build' && tab !== 'track' && (P.empty || P.short)) {
    root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, read(P.empty ? 'Your portfolio is empty. Open the <a href="#/plab/build">Enter holdings</a> tab and add what you own.' : 'These holdings share fewer than 60 trading days of history. Choose a longer window or a fund with more history on the <a href="#/plab/build">Enter holdings</a> tab.'))));
    return;
  }
  const f = { build, perf, signals: (r, P, c) => sigTab(r, P, c, { getLab, setLab, rerender }), outlook: (r, P, c) => outlookTab(r, P, c, { getLab }), actions: (r, P, c) => decisionsTab(r, P, c, { getLab }), risk, track, down: (r, P, c) => downTab(r, P, c), div: (r, P, c) => divTab(r, P, c, { getLab }), score: (r, P, c) => scoreTab(r, P, c, { getLab }), liq, climate: (r, P, c) => import('./climate.js').then((m) => m.portClimate(r, P, c, getLab().value || 1000000)), sbt, stress, vol, opt, rebal, sip, goal, intel, report }[tab] || build;
  return f(root, P, c);
}

function strip(P, tab) {
  const lab = getLab();
  const txt = P.empty ? 'No holdings yet' : P.hs.map((x, i) => `${shortName(P, x.id)} ${Math.round(P.w[i] * 100)}%`).join(' · ');
  const winSeg = seg({ options: WIN, value: lab.from, onChange: (v) => { setLab({ from: v }); rerender(); } });
  return h('div', { class: 'plab-strip' }, h('span', { class: 'faint' }, 'Portfolio:'), h('span', { class: 'plab-h' }, txt),
    tab === 'build' ? null : h('a', { href: '#/plab/build', class: 'btn sm ghost' }, 'Edit'), h('span', { class: 'grow' }), h('span', { class: 'faint' }, 'History:'), winSeg);
}
const shortName = (P, id) => (id.startsWith('MF:') ? P.M.byId.get(id).name.split(' ').slice(0, 3).join(' ') : id.startsWith('US:') ? id.slice(3) + ' (US)' : id);
const rerender = () => window.dispatchEvent(new CustomEvent('finzoid-rerender'));

// ------------------------------------------------------------------ Build
// Holdings are entered as quantities (shares or fund units) by default: weights then come from quantity × last price,
// and the portfolio value used in rupee figures is the real total. Weight entry is kept as the other mode.
const isQty = (lab) => (lab.mode || 'q') === 'q';
async function lastPrices(ids) {
  return new Map(await Promise.all(ids.map(async (id) => { const m = await E.priceMap(id).catch(() => null); const v = m ? [...m.values()] : []; return [id, v.length ? v[v.length - 1] : null]; })));
}
const qStep = (id) => (id.startsWith('MF:') ? 1000 : id.startsWith('US:') ? 100 : 1); // fund units to 3 decimals, US shares to 2
// Save holdings; in quantity mode recompute each weight (%) from quantity × price and the total value.
async function saveHoldings(hs, extra = {}) {
  const lab = { ...getLab(), ...extra };
  if (!isQty(lab)) { setLab({ ...extra, h: hs }); rerender(); return; }
  setLab({ ...extra, ...(await weighHoldings(hs)), held: undefined }); rerender(); // typing quantities means these are your holdings again
}
// Weights (%) and total value from quantity × last price. A buy price (p) entered on the Profit and loss tab is kept.
async function weighHoldings(hs) {
  const old = new Map((getLab().h || []).map((x) => [x.id, x.p]));
  const px = await lastPrices(hs.map((x) => x.id));
  const vals = hs.map((x) => (+x.q || 0) * (px.get(x.id) || 0)), tot = vals.reduce((a, v) => a + v, 0);
  const out = hs.map((x, i) => { const bp = x.p > 0 ? x.p : old.get(x.id); return { id: x.id, q: +x.q || 0, w: tot ? +(vals[i] / tot * 100).toFixed(4) : 0, ...(bp > 0 ? { p: bp } : {}) }; });
  return { h: out, ...(tot > 0 ? { value: Math.round(tot) } : {}) };
}
// The old separate tracker (My FinZoid → My portfolio, with buy prices) is folded into these holdings once.
async function mergeOldTracker() {
  const me = getMe(), port = me.port || [];
  if (!port.length || me.portMerged || !isQty(getLab())) return;
  const mine = me.lab && Array.isArray(me.lab.h) && me.lab.h.length;
  const base = mine ? getLab().h.map((x) => ({ ...x })) : [];
  for (const x of port) {
    const ex = base.find((y) => y.id === x.t);
    if (ex) { if (!(ex.p > 0)) ex.p = x.p; } else base.push({ id: x.t, q: x.q, p: x.p });
  }
  const M = await E.meta();
  setLab({ ...(await weighHoldings(base.filter((x) => M.byId.has(x.id)))) });
  setMe({ portMerged: true });
}
// Weights to quantities at the last price for a given amount (used for presets and when switching mode).
async function toQty(hs, value) {
  const px = await lastPrices(hs.map((x) => x.id)), tot = hs.reduce((a, x) => a + (+x.w || 0), 0) || 1;
  return hs.map((x) => { const p = px.get(x.id), st = qStep(x.id); const q = p ? Math.max(1 / st, Math.round(value * x.w / tot / p * st) / st) : 0; return { id: x.id, q }; });
}

async function build(root, P, c) {
  let lab = getLab();
  const M = P.M, Q = isQty(lab);
  // Holdings saved as weights (older versions, presets, share links): give each a quantity once, at the last price.
  if (Q && lab.h.some((x) => !(x.q > 0))) {
    const known = lab.h.filter((x) => M.byId.has(x.id));
    const qs = new Map((await toQty(known, lab.value || 1000000)).map((x) => [x.id, x.q]));
    setLab({ h: lab.h.map((x) => (x.q > 0 ? x : { ...x, q: qs.get(x.id) || 0 })) });
    lab = getLab();
  }
  const list = h('datalist', { id: 'plab-assets' },
    ...M.stocks.map((s) => h('option', { value: s.t }, `${s.n} (${s.g === 'NIFTY 100' || s.g === 'NIFTY 500' ? s.s : s.g})`)),
    ...M.funds.map((f) => h('option', { value: 'MF:' + f.code }, `${f.name.replace(/ - Direct Plan.*$/i, '')} (${f.cat} fund)`)),
    ...(M.us || []).map((r) => h('option', { value: 'US:' + r.t }, `${r.n} (US ${r.s}, priced in rupees)`)));
  const iA = h('input', { type: 'search', list: 'plab-assets', placeholder: 'Stock, fund or US stock, e.g. TCS, Parag, US:AAPL', 'aria-label': 'Asset' });
  const iW = h('input', { type: 'number', min: 0, step: 'any', placeholder: Q ? 'Quantity (shares or units)' : 'Weight %', 'aria-label': Q ? 'Quantity' : 'Weight' });
  const msg = h('span', { class: 'sub' });
  const add = () => {
    let id = iA.value.trim();
    if (!M.byId.has(id)) { const up = id.toUpperCase(); const hit = [...M.byId.values()].find((a) => a.id === up || a.name.toLowerCase().includes(id.toLowerCase())); id = hit ? hit.id : null; }
    if (!id) { msg.textContent = 'Not found. Pick a name from the list (Indian stocks and indices, mutual funds, US stocks).'; return; }
    const v = +iW.value;
    if (Q && !(v > 0)) { msg.textContent = 'Enter how many shares or units you hold.'; return; }
    const hs = getLab().h.filter((x) => x.id !== id); hs.push(Q ? { id, q: v } : { id, w: v || 10 });
    saveHoldings(hs);
  };
  iA.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  iW.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  const modeSeg = seg({ label: 'Enter holdings as', options: [['q', 'Quantity (shares, units)'], ['w', 'Weight %']], value: Q ? 'q' : 'w', onChange: async (v) => {
    const L = getLab();
    if (v === 'q') { const hs = L.h.every((x) => x.q > 0) ? L.h : await toQty(L.h, L.value || 1000000); saveHoldings(hs, { mode: 'q' }); }
    else { setLab({ mode: 'w', h: L.h.map((x) => ({ id: x.id, w: +(+x.w || 0).toFixed(2), ...(x.q ? { q: x.q } : {}) })) }); rerender(); }
  } });
  const usePreset = async (hs) => { if (Q) saveHoldings(await toQty(hs, getLab().value || 1000000)); else { setLab({ h: hs.map((x) => ({ ...x })) }); rerender(); } };
  // import a holdings file from a broker or depository
  const fileIn = h('input', { type: 'file', accept: '.csv,text/csv,text/plain', style: { display: 'none' } });
  const imp = h('div', { class: 'plab-import' });
  fileIn.addEventListener('change', async () => {
    const fl = fileIn.files && fileIn.files[0]; fileIn.value = '';
    if (!fl) return;
    imp.innerHTML = ''; imp.append(h('p', { class: 'sub' }, 'Reading ' + fl.name + '…'));
    try {
      if (/\.xlsx?$/i.test(fl.name)) throw new Error('This is an Excel file. Open it in Excel or Google Sheets and save it as CSV, then import the CSV.');
      const { readHoldings } = await import('../lib/brokercsv.js');
      const res = await readHoldings(await fl.text(), M);
      imp.innerHTML = '';
      if (!res.rows.length) { imp.append(h('p', { class: 'sub' }, 'No holdings matched. ' + (res.missed.length ? 'Not found: ' + res.missed.slice(0, 8).join(', ') : ''))); return; }
      const apply = (merge) => {
        const cur = merge ? getLab().h.map((x) => ({ ...x })) : [];
        for (const r of res.rows) { const ex = cur.find((x) => x.id === r.id); if (ex) { ex.q = r.q; if (r.p) ex.p = r.p; } else cur.push({ id: r.id, q: r.q, ...(r.p ? { p: r.p } : {}) }); }
        saveHoldings(cur, { mode: 'q' });
      };
      imp.append(h('div', { class: 'plab-imp-h' }, h('b', {}, `${res.rows.length} holding${res.rows.length > 1 ? 's' : ''} found in ${fl.name}`),
        res.missed.length ? h('span', { class: 'sub' }, `${res.missed.length} not on FinZoid: ${res.missed.slice(0, 6).join(', ')}${res.missed.length > 6 ? '…' : ''}`) : null),
      table({ columns: [{ key: 'raw', label: 'In the file' }, { key: 'id', label: 'FinZoid symbol' }, { key: 'name', label: 'Name' }, { key: 'q', label: 'Quantity', num: true, fmt: (v) => v.toLocaleString('en-IN') }, { key: 'p', label: 'Average cost', num: true, fmt: (v) => (v ? v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '–') }], rows: res.rows, maxHeight: 300 }),
      h('div', { class: 'wl-bar' }, button('Use these as my holdings', () => apply(false), 'primary sm'), getLab().h.length ? button('Add them to my holdings', () => apply(true), 'sm') : null, button('Cancel', () => { imp.innerHTML = ''; }, 'sm ghost')));
    } catch (e) { imp.innerHTML = ''; imp.append(h('p', { class: 'sub neg' }, 'Could not read the file: ' + (e.message || e))); }
  });
  const impBtn = button('Import from my broker (CSV)', () => fileIn.click(), 'sm');
  const pAdd = panel({ title: 'Add a holding', sub: Q ? 'Weights come from quantity × last price' : 'Weights are rescaled to 100%', span: 12, actions: [impBtn, fileIn] });
  pAdd.body.append(h('div', { class: 'wl-bar' }, modeSeg), h('div', { class: 'wl-bar' }, iA, list, iW, button('Add', add, 'primary sm'), msg),
    h('div', { class: 'plab-presets' }, h('span', { class: 'faint' }, 'Start from:'),
      ...PRESETS.map(([n, hs]) => button(n, () => usePreset(hs), 'sm')),
      button('Clear', () => { setLab({ h: [] }); rerender(); }, 'sm ghost')), imp,
    Q ? h('p', { class: 'sub', style: 'padding:0 14px 12px' }, 'Type the number of shares (or mutual fund units) you own, as shown in your demat or fund statement, or import the holdings file from your broker (Zerodha Console, Groww, Upstox, Angel One and others: download holdings as CSV). FinZoid values each one at the last closing price; that total is used for the rupee figures (VaR, stress losses, the report). For an index, the quantity is in index units.') : '');

  const pH = panel({ title: 'Holdings', span: 12, flush: true });
  const px = await lastPrices(lab.h.map((x) => x.id));
  const tot = lab.h.reduce((a, x) => a + (+x.w || 0), 0);
  const rows = lab.h.map((x) => ({ ...x, a: M.byId.get(x.id), px: px.get(x.id), val: Q ? (+x.q || 0) * (px.get(x.id) || 0) : null }));
  const totVal = rows.reduce((a, r) => a + (r.val || 0), 0);
  const inCell = (r, key) => { const i = h('input', { type: 'number', value: r[key] ?? '', min: 0, step: 'any', class: 'plab-w', 'aria-label': (key === 'q' ? 'Quantity of ' : 'Weight of ') + r.id }); i.addEventListener('change', () => saveHoldings(getLab().h.map((y) => (y.id === r.id ? { ...y, [key]: +i.value } : y)))); return i; };
  pH.body.append(table({
    columns: [
      { key: 'id', label: 'Holding', fmt: (v, r) => (r.a ? r.a.name : v + ' (not found)') },
      { key: 'k', label: 'Type', fmt: (v, r) => (r.a ? r.a.kind + (r.a.sector && r.a.kind !== 'index' ? ' · ' + r.a.sector : '') : '') },
      ...(Q ? [
        { key: 'q', label: 'Quantity', num: true, nosort: true, fmt: (v, r) => inCell(r, 'q') },
        { key: 'px', label: 'Last price (Rs)', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 2)) },
        { key: 'val', label: 'Value (Rs)', num: true, fmt: (v) => (v == null ? '–' : Math.round(v).toLocaleString('en-IN')) },
        { key: 'n', label: 'Share', num: true, fmt: (v, r) => pct(totVal ? r.val / totVal : 0) },
      ] : [
        { key: 'w', label: 'Weight input', num: true, nosort: true, fmt: (v, r) => inCell(r, 'w') },
        { key: 'n', label: 'Share', num: true, fmt: (v, r) => pct(tot ? r.w / tot : 0) },
      ]),
      { key: 'x', label: '', nosort: true, fmt: (v, r) => h('button', { type: 'button', class: 'btn sm ghost', onclick: () => saveHoldings(getLab().h.filter((y) => y.id !== r.id)) }, 'Remove') },
    ], rows, maxHeight: 0 }));
  if (Q && lab.held) pH.body.append(h('div', { class: 'wl-bar' }, h('span', { class: 'sub' }, 'These are the quantities of a mix applied from the Optimise tab, at the same total value. Your own quantities are kept: the Rebalance tab lists the orders to get from them to this mix.'),
    button('Restore my quantities', () => saveHoldings(lab.held.map((x) => ({ ...x }))), 'sm'), h('a', { href: '#/plab/rebal', class: 'btn sm ghost' }, 'Rebalance')));
  if (Q && rows.length) pH.body.append(h('p', { class: 'sub', style: 'padding:8px 14px' }, `Total value Rs ${Math.round(totVal).toLocaleString('en-IN')} at the last close. US holdings are shown in rupees at today's USD/INR rate.`));
  root.append(h('div', { class: 'grid' }, pAdd.el, pH.el));
  if (P.empty) return;
  if (P.short) { root.append(read('These holdings share fewer than 60 trading days. Choose a longer window or other holdings.')); return; }
  const k = kpis(perfKpis(P));
  const usNote = P.ids.some((id) => id.startsWith('US:')) ? h('div', { class: 's12' }, read('US holdings are converted to rupees with each day\'s USD/INR rate, so their returns include the rupee\'s moves. US history starts in 2022. US markets close about 10 hours after India, so same-day correlations between Indian and US holdings look lower than they are, and one-day VaR is somewhat understated; weekly views are more reliable.')) : null;
  const pG = panel({ title: 'Growth of Rs 100', sub: `${P.A.dates[0]} to ${P.A.dates[P.A.dates.length - 1]} · ${P.r.length} trading days`, span: 12 });
  const cg = chartBox('tall'); pG.body.append(cg);
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), usNote, pG.el,
    h('div', { class: 's12' }, read(`Next: <a href="#/plab/risk">Risk and VaR</a>, <a href="#/plab/stress">Stress tests</a>, <a href="#/plab/opt">Optimise</a>, <a href="#/plab/goal">Goal planner</a>. Share this portfolio with others:`), shareBtn(P))));
  draw(cg, [line(P.A.dates, E.growth(P.r), 'Your portfolio', c.accent), line(P.A.dates, E.growth(P.rb), 'NIFTY 50', c.c[0], { line: { width: 1.4, color: c.c[0] } })],
    { yaxis: { title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 } });
}

// ------------------------------------------------------------------ Profit and loss
// Same holdings as the Holdings tab, valued at the last close, against the average price paid (entered here).
async function track(root, P, c) {
  const lab = getLab();
  if (!isQty(lab)) {
    root.append(read('Profit and loss needs quantities. On the <a href="#/plab/build">Enter holdings</a> tab, choose "Quantity (shares, units)" under "Enter holdings as".'));
    return;
  }
  const M = await E.meta();
  const hs = lab.h.filter((x) => x.q > 0 && M.byId.has(x.id));
  if (!hs.length) { root.append(read('No holdings yet. Add what you own on the <a href="#/plab/build">Enter holdings</a> tab, then come back here to enter the price you paid for each.')); return; }
  const maps = await Promise.all(hs.map((x) => E.priceMap(x.id).catch(() => null)));
  const rows = hs.map((x, i) => {
    const v = maps[i] ? [...maps[i].values()] : [], d = maps[i] ? [...maps[i].keys()] : [];
    const px = v.length ? v[v.length - 1] : null, prev = v.length > 1 ? v[v.length - 2] : null;
    const val = px != null ? x.q * px : null, cost = x.p > 0 ? x.q * x.p : null;
    return { id: x.id, name: M.byId.get(x.id).name, q: x.q, p: x.p > 0 ? x.p : null, px, day: d[d.length - 1], val, cost,
      pnl: cost != null && val != null ? val - cost : null, ret: cost ? val / cost - 1 : null, d1: px != null && prev ? px / prev - 1 : null, dRs: px != null && prev ? x.q * (px - prev) : null };
  });
  const V = rows.reduce((a, r) => a + (r.val || 0), 0);
  const priced = rows.filter((r) => r.cost != null);
  const Cst = priced.reduce((a, r) => a + r.cost, 0), Vp = priced.reduce((a, r) => a + r.val, 0);
  const dRs = rows.reduce((a, r) => a + (r.dRs || 0), 0);
  const tone = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
  const k = kpis([
    { l: 'Value', v: rs(V), d: `${rows.length} holdings, last close` },
    { l: 'Invested', v: priced.length ? rs(Cst) : '–', d: priced.length === rows.length ? 'all buy prices entered' : `${priced.length} of ${rows.length} buy prices entered` },
    { l: 'Profit or loss', v: priced.length ? rs(Vp - Cst) : '–', d: priced.length ? spct(Vp / Cst - 1) : 'enter buy prices below', tone: priced.length ? tone(Vp - Cst) : '' },
    { l: 'Last day', v: rs(dRs), d: V ? spct(dRs / (V - dRs), 2) : '', tone: tone(dRs) },
  ]);
  const bpCell = (r) => {
    const i = h('input', { type: 'number', value: r.p ?? '', min: 0, step: 'any', class: 'plab-w', placeholder: 'Rs', 'aria-label': 'Average buy price of ' + r.id });
    i.addEventListener('change', () => { setLab({ h: getLab().h.map((y) => (y.id === r.id ? { ...y, p: +i.value > 0 ? +i.value : undefined } : y)) }); rerender(); });
    return i;
  };
  const pT = panel({ title: 'Your holdings', sub: 'type the average price you paid for each', span: 12, flush: true });
  pT.body.append(table({
    columns: [
      { key: 'name', label: 'Holding' },
      { key: 'q', label: 'Quantity', num: true, fmt: (v) => v.toLocaleString('en-IN', { maximumFractionDigits: 3 }) },
      { key: 'p', label: 'Avg buy price (Rs)', num: true, nosort: true, fmt: (v, r) => bpCell(r) },
      { key: 'px', label: 'Last price (Rs)', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 2)) },
      { key: 'val', label: 'Value (Rs)', num: true, fmt: (v) => (v == null ? '–' : Math.round(v).toLocaleString('en-IN')) },
      { key: 'pnl', label: 'Profit or loss (Rs)', num: true, fmt: (v) => (v == null ? '–' : Math.round(v).toLocaleString('en-IN')), cls: tone },
      { key: 'ret', label: 'Return', num: true, fmt: (v) => (v == null ? '–' : spct(v)), cls: tone },
      { key: 'd1', label: 'Last day', num: true, fmt: (v) => (v == null ? '–' : spct(v, 2)), cls: tone },
    ], rows, maxHeight: 0, initialSort: ['val', -1] }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pT.el,
    h('div', { class: 's12' }, read('Quantities come from the <a href="#/plab/build">Enter holdings</a> tab; change them there. Prices are the last daily close, adjusted for splits and bonuses, and US holdings are in rupees at the day\'s USD/INR rate. Profit or loss is before tax and charges. Buy prices are saved only in this browser and also feed the "your buy price" column on the <a href="#/plab/signals">Signals</a> tab.'))));
}

function shareBtn(P) {
  return button('Copy share link', async () => {
    const p = P.hs.map((x, i) => `${x.id}~${(P.w[i] * 100).toFixed(1)}`).join(',');
    const url = location.origin + location.pathname + '#/plab/build?p=' + encodeURIComponent(p);
    try { await navigator.clipboard.writeText(url); toastMsg('Link copied. Anyone opening it sees this portfolio.'); } catch (e) { prompt('Copy this link', url); }
  }, 'sm');
}
function toastMsg(t) { const el = h('div', { class: 'toast', role: 'status' }, t); document.body.append(el); setTimeout(() => el.remove(), 2600); }

function perfKpis(P) {
  const s = P.st;
  return [
    { l: 'Return a year (CAGR)', v: pct(s.cagr), d: `NIFTY 50 ${pct(s.bcagr)}`, tone: s.cagr >= s.bcagr ? 'pos' : 'neg' },
    { l: 'Volatility', v: pct(s.vol), d: `NIFTY 50 ${pct(s.bvol)}` },
    { l: 'Sharpe ratio', v: fmt(s.sharpe), d: `risk-free ${pct(E.RF)}` },
    { l: 'Worst fall', v: pct(s.mdd), d: 'peak to trough', tone: 'neg' },
    { l: 'Beta to NIFTY', v: fmt(s.beta), d: `R² ${pct(s.r2, 0)}` },
  ];
}

// ------------------------------------------------------------------ Performance
async function perf(root, P, c) {
  const s = P.st;
  const k = kpis([...perfKpis(P),
    { l: 'Alpha a year', v: spct(s.alpha), d: `t = ${fmt(s.alphaT)}${Math.abs(s.alphaT) < 2 ? ', not significant' : ', significant'}`, tone: s.alpha >= 0 ? 'pos' : 'neg' },
    { l: 'Sortino', v: fmt(s.sortino), d: 'downside risk only' },
    { l: 'Tracking error', v: pct(s.te), d: `information ratio ${fmt(s.ir)}` },
  ]);
  const p1 = panel({ title: 'Growth of Rs 100 vs NIFTY 50', span: 7 }), c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'Drawdown', sub: 'Fall from the last peak', span: 5 }), c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'Rolling one-year numbers', span: 7 }), c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Calendar years', span: 5 }), c4 = chartBox(); p4.body.append(c4);
  const p5 = panel({ title: 'Each holding over the same days', span: 12, flush: true });
  p5.body.append(table({
    columns: [{ key: 'name', label: 'Holding' }, { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v) }, { key: 'cagr', label: 'CAGR', num: true, fmt: (v) => pct(v), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
      { key: 'vol', label: 'Volatility', num: true, fmt: (v) => pct(v) }, { key: 'sharpe', label: 'Sharpe', num: true, fmt: (v) => fmt(v) }, { key: 'mdd', label: 'Worst fall', num: true, fmt: (v) => pct(v) },
      { key: 'beta', label: 'Beta', num: true, fmt: (v) => fmt(v) }, { key: 'alpha', label: 'Alpha', num: true, fmt: (v) => spct(v) }],
    rows: P.per.map((x, i) => ({ ...x, name: P.names[i], w: P.w[i] })), maxHeight: 0, initialSort: ['w', -1] }));
  const best = Math.max(...P.r), worst = Math.min(...P.r);
  const bi = P.r.indexOf(best), wi = P.r.indexOf(worst);
  const FM = full(P.r, P.rb, P.A.dates), FB = full(P.rb, null, P.A.dates);
  const BKEY = new Set(['bcagr', 'active', 'beta', 'corr', 'r2', 'alpha', 'alphaT', 'jensen', 'te', 'ir', 'upCap', 'dnCap', 'batting', 'roll1yBeat', 'treynor', 'm2', 'm2x']);
  const mrows = ROWS.map(([g, l, key, f, ex]) => ({ g, l, p: fmtMetric(FM[key], f), b: BKEY.has(key) ? (key === 'beta' || key === 'corr' ? '1.00' : key === 'r2' ? '100.00%' : key === 'bcagr' ? fmtMetric(FM.bcagr, f) : key === 'm2' ? fmtMetric(FM.bcagr != null ? FB.am : null, f) : '–') : fmtMetric(FB[key], f), ex }));
  const p6 = panel({ title: `All metrics (${ROWS.length})`, sub: 'Portfolio and NIFTY 50 over the same days', span: 12, flush: true, cls: 'wrapcells',
    actions: [button('Download (CSV)', () => downloadCSV('finzoid-metrics.csv', mrows.map((r) => ({ group: r.g, metric: r.l, portfolio: r.p, nifty50: r.b, meaning: r.ex }))), 'sm'), h('a', { href: '#/plab/report', class: 'btn sm primary' }, 'PDF report')] });
  p6.body.append(table({ columns: [{ key: 'g', label: 'Group', nosort: true }, { key: 'l', label: 'Metric', nosort: true }, { key: 'p', label: 'Portfolio', num: true, nosort: true, cls: 'strong' }, { key: 'b', label: 'NIFTY 50', num: true, nosort: true }, { key: 'ex', label: 'What it means', nosort: true, cls: 'faint' }],
    rows: mrows, maxHeight: 0, rowClass: (r) => (mrows.indexOf(r) > 0 && mrows[mrows.indexOf(r) - 1].g !== r.g ? 'grp-top' : '') }));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mm = monthly(P.A.dates, P.r), yrs = [...new Set(mm.map((x) => x[0].slice(0, 4)))];
  const ymap = new Map(E.yearly(P.A.dates, P.r)), ybm = new Map(E.yearly(P.A.dates, P.rb));
  const mrow = yrs.map((y) => { const o = { y, yr: ymap.get(y), nf: ybm.get(y) }; mm.filter((x) => x[0].startsWith(y)).forEach((x) => { o['m' + x[0].slice(5)] = x[1]; }); return o; });
  const tone = (v) => (v == null ? '' : v >= 0 ? 'pos' : 'neg');
  const p7 = panel({ title: 'Monthly returns', sub: 'Calendar months; the year column compounds them', span: 12, flush: true });
  p7.body.append(table({ columns: [{ key: 'y', label: 'Year' }, ...MON.map((m, i) => ({ key: 'm' + String(i + 1).padStart(2, '0'), label: m, num: true, nosort: true, fmt: (v) => (v == null ? '' : spct(v, 1)), cls: tone })),
    { key: 'yr', label: 'Year', num: true, fmt: (v) => spct(v, 1), cls: (v) => tone(v) + ' strong' }, { key: 'nf', label: 'NIFTY 50', num: true, fmt: (v) => spct(v, 1), cls: tone }], rows: mrow, maxHeight: 0 }));
  const p8 = panel({ title: 'Worst drawdowns', sub: 'Peak, lowest point and recovery', span: 12, flush: true });
  p8.body.append(table({ columns: [{ key: 'depth', label: 'Fall', num: true, fmt: (v) => spct(v, 1), cls: 'neg' }, { key: 'peak', label: 'Peak' }, { key: 'trough', label: 'Lowest' }, { key: 'rec', label: 'Recovered', fmt: (v) => v || 'not yet' },
    { key: 'fall', label: 'Days falling', num: true }, { key: 'back', label: 'Days to recover', num: true, fmt: (v) => (v == null ? '–' : v) }, { key: 'total', label: 'Total days', num: true }], rows: FM.ddList, maxHeight: 0 }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), p1.el, p2.el, p3.el, p4.el, p5.el, p6.el, p7.el, p8.el,
    h('div', { class: 's12' }, read(
      `Best day ${spct(best, 2)} on ${P.A.dates[bi + 1]}; worst day ${spct(worst, 2)} on ${P.A.dates[wi + 1]}.`,
      `Alpha is the yearly return left after removing what NIFTY's moves explain (beta × market). A t-statistic below 2 means it could easily be luck. Stocks use prices adjusted for splits and dividends; funds use NAV, which is after fund expenses.`))));
  const D = P.A.dates;
  draw(c1, [line(D, E.growth(P.r), 'Portfolio', c.accent), line(D, E.growth(P.rb), 'NIFTY 50', c.c[0], { line: { width: 1.4, color: c.c[0] } })], { hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
  const dd = E.drawdowns(P.r).dd, ddb = E.drawdowns(P.rb).dd;
  draw(c2, [line(D, dd.map((x) => x * 100), 'Portfolio', c.neg, { fill: 'tozeroy', fillcolor: withAlpha(c.neg, 0.15) }), line(D, ddb.map((x) => x * 100), 'NIFTY 50', c.muted, { line: { width: 1, color: c.muted } })], { yaxis: { title: { text: '%' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
  if (P.r.length > 300) {
    const ro = E.rolling(P.r, P.rb);
    const x = ro.idx.map((i) => D[i]);
    draw(c3, [line(x, ro.ret.map((v) => v * 100), '1-year return %', c.accent), line(x, ro.vol.map((v) => v * 100), 'Volatility %', c.c[1]), line(x, ro.beta.map((v) => v * 100), 'Beta × 100', c.c[2])], { hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 }, shapes: [hline(0, c.line2)] });
  } else c3.append(read('Needs more than 300 days. Pick a longer window.'));
  const yp = E.yearly(D, P.r), yb = new Map(E.yearly(D, P.rb));
  draw(c4, [bars(yp.map((y) => y[0]), yp.map((y) => y[1] * 100), 'Portfolio', c.accent), bars(yp.map((y) => y[0]), yp.map((y) => (yb.get(y[0]) ?? 0) * 100), 'NIFTY 50', c.c[0])], { barmode: 'group', yaxis: { title: { text: '%' } }, legend: { orientation: 'h', y: -0.2 } });
}

// ------------------------------------------------------------------ Risk
async function risk(root, P, c) {
  const lab = getLab();
  const V = lab.value || 1000000;
  const v99 = E.varAll(P.r, P.A.R, P.w, 0.99), v95 = E.varAll(P.r, P.A.R, P.w, 0.95);
  const win = Math.min(500, Math.max(120, P.r.length - 250));
  const kp = E.kupiec(P.r, win, Math.min(250, P.r.length - win));
  const rc = E.riskContrib(P.A.R, P.w);
  const sig = P.A.R.map((x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length) * Math.sqrt(252));
  const dr = P.w.reduce((a, w, i) => a + w * sig[i], 0) / rc.vol;
  const eff = 1 / P.w.reduce((a, w) => a + w * w, 0);
  const valIn = numInput({ label: 'Portfolio value', value: V, suffix: 'Rs', onChange: (v) => { setLab({ value: Math.max(1000, v) }); rerender(); } });
  const k = kpis([
    { l: '1-day VaR 99% (filtered)', v: rs(v99[2].v * V), d: pct(v99[2].v, 2) + ' of value' },
    { l: 'Expected shortfall 99%', v: rs(v99[2].es * V), d: 'average loss beyond VaR' },
    { l: 'Backtest breaches', v: `${kp.x} of ${kp.n}`, d: `expected ${fmt(kp.expected, 1)} · Kupiec p ${pval(kp.p)}`, tone: kp.p < 0.05 ? 'neg' : 'pos' },
    { l: 'Diversification ratio', v: fmt(dr), d: '1 = no benefit from mixing' },
    { l: 'Effective holdings', v: fmt(eff, 1), d: `of ${P.w.length} (1 / sum of squared weights)` },
  ]);
  const p1 = panel({ title: 'VaR and expected shortfall, four methods', sub: 'One day ahead', span: 12, flush: true });
  p1.body.append(table({
    columns: [{ key: 'm', label: 'Method' }, { key: 'v95', label: 'VaR 95%', num: true, fmt: (v) => `${pct(v, 2)} · ${rs(v * V)}` }, { key: 'v', label: 'VaR 99%', num: true, fmt: (v) => `${pct(v, 2)} · ${rs(v * V)}` },
      { key: 'es', label: 'ES 99%', num: true, fmt: (v) => `${pct(v, 2)} · ${rs(v * V)}` }, { key: 'note', label: 'How it works' }],
    rows: v99.map((x, i) => ({ ...x, v95: v95[i].v })), maxHeight: 0 }));
  const p2 = panel({ title: 'Daily returns and the 99% VaR', span: 6 }), c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'VaR backtest', sub: `Rolling ${win}-day historical VaR 99%, last ${kp.n} days`, span: 6 }), c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Where the risk comes from', sub: 'Share of weight vs share of risk', span: 6 }), c4 = chartBox(); p4.body.append(c4);
  const p5 = panel({ title: 'Correlation of daily returns', span: 6 }), c5 = chartBox('tall'); p5.body.append(c5);
  const top = P.w.map((w, i) => [i, rc.share[i] - w]).sort((a, b) => b[1] - a[1])[0];
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12 plab-val' }, valIn), h('div', { class: 's12' }, k), p1.el, p2.el, p3.el, p4.el, p5.el,
    h('div', { class: 's12' }, read(
      `On 99 days out of 100 the loss should stay below the VaR. The backtest counts how often it did not: ${kp.x} breaches against ${fmt(kp.expected, 1)} expected. ${kp.p < 0.05 ? 'The Kupiec test rejects the model at 5%, so the history-based VaR is not reliable for this mix.' : 'The Kupiec test does not reject the model at 5%.'}`,
      `${P.names[top[0]]} adds the most risk compared with its weight: ${pct(P.w[top[0]])} of the money but ${pct(rc.share[top[0]])} of the risk. Shares of risk use the covariance of returns (component VaR), so they add up to 100%.`))));
  const sorted = P.r.map((x) => x * 100);
  draw(c2, [{ type: 'histogram', x: sorted, nbinsx: 70, marker: { color: withAlpha(c.accent, 0.7) }, name: 'days' }], { shapes: [vline(-v99[0].v * 100, c.neg, 'dash'), vline(-v99[2].v * 100, c.warn, 'dot')], xaxis: { title: { text: 'Daily return %' } }, yaxis: { title: { text: 'Days' } }, showlegend: false,
    annotations: [{ x: -v99[0].v * 100, y: 1, yref: 'paper', text: 'Historical', showarrow: false, font: { color: c.neg, size: 10 }, xanchor: 'right' }, { x: -v99[2].v * 100, y: 0.92, yref: 'paper', text: 'Filtered', showarrow: false, font: { color: c.warn, size: 10 }, xanchor: 'left' }] });
  const L = kp.lines, xd = L.map((x) => P.A.dates[x[0] + 1]);
  draw(c3, [bars(xd, L.map((x) => x[2] * 100), 'Return', L.map((x) => (x[3] ? c.neg : withAlpha(c.muted, 0.5)))), line(xd, L.map((x) => x[1] * 100), '−VaR 99%', c.warn, { line: { width: 1.5, color: c.warn } })], { yaxis: { title: { text: '%' } }, bargap: 0, legend: { orientation: 'h', y: -0.2 } });
  draw(c4, [bars(P.names.map(trim), P.w.map((x) => x * 100), 'Weight %', c.c[0]), bars(P.names.map(trim), rc.share.map((x) => x * 100), 'Risk %', c.neg)], { barmode: 'group', yaxis: { title: { text: '%' } }, legend: { orientation: 'h', y: -0.3 } });
  const cm = E.corrMatrix(P.A.R);
  draw(c5, [{ type: 'heatmap', x: P.names.map(trim), y: P.names.map(trim), z: cm, zmin: -1, zmax: 1, colorscale: [[0, '#338ced'], [0.5, c.panel2 || '#333'], [1, '#eb6263']], text: cm.map((r) => r.map((v) => v.toFixed(2))), texttemplate: '%{text}', textfont: { size: 10, color: c.text }, showscale: false, hovertemplate: '%{y} · %{x}: %{z:.2f}<extra></extra>' }], { yaxis: { autorange: 'reversed' }, margin: { l: 110, b: 90 } });
}
const trim = (n) => (n.length > 18 ? n.slice(0, 17) + '…' : n);

// ------------------------------------------------------------------ Stress tests
async function stress(root, P, c) {
  const V = getLab().value || 1000000;
  const S = await E.stress(P.ids, P.w, P.per.map((x) => x.beta));
  const shocks = [-0.05, -0.1, -0.2, -0.3].map((m) => ({ n: `NIFTY ${spct(m, 0)}`, port: P.w.reduce((a, w, i) => a + w * P.per[i].beta * m, 0), nifty: m }));
  const k = kpis([
    { l: 'Worst replayed scenario', v: spct(Math.min(...S.map((s) => s.port))), d: S.reduce((a, s) => (s.port < a.port ? s : a)).n, tone: 'neg' },
    { l: 'Loss in rupees', v: rs(Math.min(...S.map((s) => s.port)) * V), d: `on ${rs(V)}` },
    { l: 'Beta-implied, NIFTY −20%', v: spct(shocks[2].port), d: 'using each holding\'s beta' },
  ]);
  const pT = panel({ title: 'Past crises replayed on today\'s weights', sub: 'Click a row for the holdings', span: 7, flush: true });
  const pC = panel({ title: 'Portfolio vs NIFTY 50', span: 5 }), cC = chartBox('tall'); pC.body.append(cC);
  const pD = panel({ title: 'Holdings in the scenario', span: 12, flush: true });
  const showDetail = (s) => {
    pD.body.innerHTML = '';
    pD.el.querySelector('h3').textContent = `Holdings in: ${s.n}`;
    pD.body.append(table({ columns: [{ key: 'name', label: 'Holding' }, { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v) }, { key: 'r', label: 'Return in window', num: true, fmt: (v, r) => spct(v) + (r.px ? ' (beta proxy)' : ''), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'cn', label: 'Contribution', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') }],
      rows: s.per.map((x, i) => ({ ...x, name: P.names[i], w: P.w[i], cn: P.w[i] * (x.r ?? 0) })), maxHeight: 0, initialSort: ['cn', 1] }));
  };
  pT.body.append(table({
    columns: [{ key: 'n', label: 'Scenario' }, { key: 'win', label: 'Dates' }, { key: 'port', label: 'Portfolio', num: true, fmt: (v) => spct(v), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'nifty', label: 'NIFTY 50', num: true, fmt: (v) => spct(v), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
      { key: 'rs', label: 'Rs', num: true, fmt: (v) => rs(v) }, { key: 'proxy', label: 'Proxy', num: true, tip: 'Holdings without data then, estimated as beta × NIFTY', fmt: (v) => (v ? v : '–') }],
    rows: S.map((s) => ({ ...s, win: s.a === s.b ? s.a : `${s.a} → ${s.b}`, rs: s.port * V })), maxHeight: 0, onRowClick: showDetail }));
  const pS = panel({ title: 'Simple market shocks', sub: 'Each holding moves by its beta × the NIFTY move', span: 12, flush: true });
  pS.body.append(table({ columns: [{ key: 'n', label: 'Shock' }, { key: 'port', label: 'Portfolio', num: true, fmt: (v) => spct(v), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'rs', label: 'Rs on value', num: true, fmt: (v) => rs(v) }], rows: shocks.map((s) => ({ ...s, rs: s.port * V })), maxHeight: 0 }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pT.el, pC.el, pD.el, pS.el,
    h('div', { class: 's12' }, read('Replays assume you held today\'s weights from the first day of the window without trading. A holding that did not exist yet is estimated as its beta × NIFTY\'s move and marked as a proxy. Beta shocks miss what happens in real crises, when correlations jump towards 1.'))));
  showDetail(S.reduce((a, s) => (s.port < a.port ? s : a)));
  draw(cC, [bars(S.map((s) => s.port * 100), S.map((s) => s.n), 'Portfolio', c.accent, { orientation: 'h' }), bars(S.map((s) => s.nifty * 100), S.map((s) => s.n), 'NIFTY 50', c.c[0], { orientation: 'h' })], { barmode: 'group', xaxis: { title: { text: '%' } }, yaxis: { autorange: 'reversed' }, legend: { orientation: 'h', y: -0.12 }, margin: { l: 160 } });
}

// ------------------------------------------------------------------ Volatility
async function vol(root, P, c) {
  if (P.r.length < 400) { root.append(read('The volatility models need at least 400 days. Choose a longer history window above.')); return; }
  const test = Math.min(250, Math.floor(P.r.length / 3));
  const M = E.volModels(P.r, test);
  const ann = (v) => Math.sqrt(v * 252);
  const best = Object.entries(M.score).sort((a, b) => a[1] - b[1])[0][0];
  const lr = M.garch.a + M.garch.b;
  const k = kpis([
    ...Object.entries(M.next).map(([n, v]) => ({ l: `Tomorrow, ${n}`, v: pct(ann(v)), d: `daily ${pct(Math.sqrt(v), 2)} · VaR99 ${pct(2.326 * Math.sqrt(v), 2)}`, tone: n === best ? 'pos' : '' })),
    { l: 'GARCH long-run volatility', v: pct(ann(M.garch.om / (1 - lr))), d: `persistence ${fmt(lr, 3)} · half-life ${fmt(Math.log(0.5) / Math.log(lr), 0)} days` },
  ]);
  const n = P.r.length, from = Math.max(22, n - 500);
  const D = P.A.dates.slice(from + 1, n + 1);
  const rv = []; for (let t = from; t < n; t++) { let s = 0; for (let i = Math.max(0, t - 20); i <= t; i++) s += P.r[i] ** 2; rv.push(Math.sqrt(s / Math.min(21, t + 1) * 252) * 100); }
  const p1 = panel({ title: 'Volatility forecasts vs what happened', sub: 'Annualised %. Grey: realised volatility over the past 21 days', span: 12 }), c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: `Out-of-sample score, last ${test} days`, sub: 'QLIKE loss, lower is better', span: 6, flush: true });
  const base = M.score.EWMA;
  p2.body.append(table({ columns: [{ key: 'n', label: 'Model' }, { key: 's', label: 'QLIKE', num: true, fmt: (v) => fmt(v, 4) }, { key: 'g', label: 'vs EWMA', num: true, fmt: (v) => (v === 0 ? '–' : spct(v, 2)), cls: (v) => (v < 0 ? 'pos' : v > 0 ? 'neg' : '') }],
    rows: Object.entries(M.score).map(([n, s]) => ({ n, s, g: s - base })), maxHeight: 0, initialSort: ['s', 1] }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), p1.el, p2.el,
    h('div', { class: 's6' }, read(
      `Models were fitted on the days before the test window and then forecast one day at a time. ${best} scored best here.`,
      'EWMA weights recent squared returns (λ = 0.94). GARCH(1,1) adds mean reversion to a long-run level. HAR uses daily, weekly and monthly averages. With only closing prices, squared returns are a noisy volatility measure, so differences between models are small. The <a href="#/today/volfc">Market Today forecasts</a> use intraday ranges and include the rough-volatility model.'))));
  const sl = (a) => a.slice(from, n).map((v) => ann(v) * 100);
  draw(c1, [line(D, rv, 'Realised (21 days)', c.muted, { line: { width: 1, color: c.muted } }), line(D, sl(M.ew), 'EWMA', c.c[0], { line: { width: 1.4, color: c.c[0] } }), line(D, sl(M.ga), 'GARCH(1,1)', c.accent, { line: { width: 1.4, color: c.accent } }), line(D, sl(M.har), 'HAR', c.c[2], { line: { width: 1.4, color: c.c[2] } })],
    { yaxis: { title: { text: '% a year' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 }, shapes: [vline(P.A.dates[M.split + 1], c.line2, 'dot')] });
}

// ------------------------------------------------------------------ Optimise
async function opt(root, P, c) {
  if (P.w.length < 2) { root.append(read('Add at least two holdings to optimise.')); return; }
  const lab = getLab();
  const cap = lab.cap || 0.4;
  const O = E.optimise(P.A.R, Math.max(cap, 1 / P.w.length + 1e-9));
  const cur = O.desc(P.w);
  const capSeg = seg({ label: 'Largest weight allowed', options: [[0.25, '25%'], [0.4, '40%'], [0.6, '60%'], [1, 'No cap']], value: cap, onChange: (v) => { setLab({ cap: +v }); rerender(); } });
  const p1 = panel({ title: 'Risk and return of 2,500 random mixes', sub: 'Colour shows the Sharpe ratio', span: 6 }), c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Suggested weights', sub: 'Study only, not advice', span: 6, flush: true });
  const sets = { 'Your weights': cur, ...O.sets };
  const rows = P.names.map((n, i) => { const r = { n }; for (const [k, s] of Object.entries(sets)) r[k] = s.w[i]; return r; });
  const SH = { 'Your weights': 'Yours', 'Minimum risk': 'Min risk', 'Best Sharpe': 'Max Sharpe', 'Risk parity': 'Parity', 'Equal weight': 'Equal' };
  p2.body.append(table({ columns: [{ key: 'n', label: 'Holding', fmt: trim }, ...Object.keys(sets).map((k) => ({ key: k, label: SH[k], num: true, fmt: (v) => pct(v, 0) }))], rows, maxHeight: 0 }));
  const sumRows = Object.entries(sets).map(([k, s]) => ({ k, ret: s.ret, vol: s.vol, sharpe: s.sharpe, x: '' }));
  p2.body.append(table({ columns: [{ key: 'k', label: 'Mix' }, { key: 'ret', label: 'Exp. return', num: true, fmt: (v) => pct(v) }, { key: 'vol', label: 'Volatility', num: true, fmt: (v) => pct(v) }, { key: 'sharpe', label: 'Sharpe', num: true, fmt: (v) => fmt(v) },
    { key: 'x', label: '', nosort: true, fmt: (v, r) => (r.k === 'Your weights' ? '' : h('button', { type: 'button', class: 'btn sm', onclick: () => { const L = getLab(); setLab({ ...(isQty(L) && !L.held ? { held: L.h.filter((x) => x.q > 0).map((x) => ({ id: x.id, q: x.q })) } : {}), h: P.ids.map((id, i) => ({ id, w: +(sets[r.k].w[i] * 100).toFixed(1) })).filter((x) => x.w > 0.05) }); toastMsg(`Applied ${r.k} weights`); rerender(); } }, 'Use')) }], rows: sumRows, maxHeight: 0 }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, capSeg), p1.el, p2.el,
    h('div', { class: 's12' }, read(
      'Expected returns are past average returns pulled halfway towards the average of your holdings, because past means are a very noisy guide to the future. Minimum risk and risk parity use only the covariance, which is more stable. Risk parity gives each holding the same share of risk.',
      'Optimisers love whatever did best recently. Treat the output as a way to see trade-offs, not as a recommendation.'))));
  const cl = O.cloud;
  const tr = [{ type: 'scatter', mode: 'markers', x: cl.map((p) => p[0] * 100), y: cl.map((p) => p[1] * 100), marker: { size: 4, color: cl.map((p) => p[2]), colorscale: 'Viridis', showscale: true, colorbar: { title: { text: 'Sharpe', font: { size: 10 } }, thickness: 10 } }, name: 'Random mixes', hovertemplate: 'vol %{x:.1f}% · return %{y:.1f}%<extra></extra>' }];
  const mk = { 'Your weights': ['circle', c.text], 'Minimum risk': ['diamond', c.c[0]], 'Best Sharpe': ['star', c.accent], 'Risk parity': ['square', c.c[2]], 'Equal weight': ['triangle-up', c.c[4]] };
  for (const [k, s] of Object.entries(sets)) tr.push({ type: 'scatter', mode: 'markers', x: [s.vol * 100], y: [s.ret * 100], name: k, marker: { size: 14, symbol: mk[k][0], color: mk[k][1], line: { width: 1.5, color: c.panel } } });
  draw(c1, tr, { xaxis: { title: { text: 'Volatility, % a year' } }, yaxis: { title: { text: 'Expected return, % a year' } }, legend: { orientation: 'h', y: -0.18 } });
}

// ------------------------------------------------------------------ Rebalance planner
// Shares to buy or sell so that current holdings match the weights on the Holdings tab, with Indian delivery charges.
async function rebal(root, P, c) {
  const held = isQty(getLab()) ? getLab().held : null;
  const st = { src: held ? 'lab' : 'cash', cash: 500000, ...(getLab().rebal || {}) };
  if (st.src === 'lab' && !held) st.src = 'cash';
  const save = (patch) => { setLab({ rebal: { ...st, ...patch } }); rerender(); };
  const oldPort = (getMe().port || []).length && !getMe().portMerged;
  if (st.src === 'port' && !oldPort) st.src = 'cash';
  const srcSeg = seg({ label: 'Start from', options: [...(held ? [['lab', 'My quantities (before Optimise)']] : []), ['cash', 'Fresh money'], ...(oldPort ? [['port', 'My old tracker']] : []), ['paper', 'Paper account (India)']], value: st.src, onChange: (v) => save({ src: v }) });
  const cashIn = numInput({ label: st.src === 'cash' ? 'Amount to invest' : 'Add or withdraw cash', value: st.src === 'cash' ? st.cash : (st.extra || 0), suffix: 'Rs', onChange: (v) => save(st.src === 'cash' ? { cash: Math.max(0, v) } : { extra: v }) });
  // current holdings in quantities
  let cur = {};
  if (st.src === 'lab') for (const x of held) cur[x.id] = x.q;
  if (st.src === 'port') for (const x of getMe().port || []) cur[x.t] = (cur[x.t] || 0) + x.q;
  if (st.src === 'paper') { const pa = (getMe().paper || {}).in; if (pa) for (const [t, p] of Object.entries(pa.pos)) cur[t] = p.q; }
  const ids = [...new Set([...P.ids, ...Object.keys(cur)])];
  const last = new Map(await Promise.all(ids.map(async (id) => { const m = await E.priceMap(id).catch(() => null); const v = m ? [...m.values()] : []; return [id, v[v.length - 1] ?? null]; })));
  const curVal = ids.reduce((a, id) => a + (cur[id] || 0) * (last.get(id) || 0), 0);
  const total = st.src === 'cash' ? st.cash : curVal + (st.extra || 0);
  const tw = new Map(P.ids.map((id, i) => [id, P.w[i]]));
  const fee = (side, v) => { const stt = 0.001 * v, stamp = side === 'buy' ? 0.00015 * v : 0, ex = 0.0000307 * v * 1.18; return stt + stamp + ex + (side === 'sell' ? 15.34 : 0); };
  const rows = ids.map((id) => {
    const px = last.get(id); const isMF = id.startsWith('MF:'), isUS = id.startsWith('US:');
    const have = cur[id] || 0, hv = have * (px || 0);
    const want = total * (1 - 0.0015) * (tw.get(id) || 0); // 0.15% kept back for charges
    const step = isMF ? 1000 : isUS ? 100 : 1;
    // round down: buys never spend more than the money there is, sells free a little extra
    const dq = px ? Math.floor(((want - hv) / px) * step) / step : 0;
    const side = dq > 0 ? 'buy' : dq < 0 ? 'sell' : '';
    const tv = Math.abs(dq) * (px || 0);
    const ch = !side ? 0 : isMF ? (side === 'buy' ? 0.00005 * tv : 0) : isUS ? 0 : fee(side, tv);
    return { id, name: P.M.byId.get(id)?.name || id, px, have, hv, w0: curVal ? hv / curVal : 0, w1: tw.get(id) || 0, dq, side, tv, ch };
  });
  const buys = rows.filter((r) => r.side === 'buy').reduce((a, r) => a + r.tv, 0), sells = rows.filter((r) => r.side === 'sell').reduce((a, r) => a + r.tv, 0), ch = rows.reduce((a, r) => a + r.ch, 0);
  const k = kpis([
    { l: 'Value after the trades', v: rs(total), d: st.src === 'cash' ? 'fresh money' : `holdings now ${rs(curVal)}` },
    { l: 'To buy', v: rs(buys), d: `${rows.filter((r) => r.side === 'buy').length} orders` },
    { l: 'To sell', v: rs(sells), d: `${rows.filter((r) => r.side === 'sell').length} orders` },
    { l: 'Charges', v: rs(ch), d: pct((buys + sells) ? ch / (buys + sells) : 0, 2) + ' of the money traded' },
    { l: 'Cash left over', v: rs(total - rows.reduce((a, r) => a + (r.hv + (r.side === 'buy' ? r.tv : r.side === 'sell' ? -r.tv : 0)), 0) - ch), d: 'from rounding to whole shares' },
  ]);
  const pT = panel({ title: 'Orders to reach your target weights', sub: 'At the last close', span: 12, flush: true, actions: [button('Download (CSV)', () => downloadCSV('finzoid-rebalance.csv', rows.map((r) => ({ id: r.id, side: r.side, qty: Math.abs(r.dq), price: r.px, value: Math.round(r.tv), charges: r.ch.toFixed(2) }))), 'sm')] });
  pT.body.append(table({ columns: [{ key: 'name', label: 'Holding' }, { key: 'px', label: 'Last price (Rs)', num: true, fmt: (v) => fmt(v, 2) }, { key: 'have', label: 'You hold', num: true, fmt: (v) => fmt(v, v % 1 ? 3 : 0) }, { key: 'w0', label: 'Weight now', num: true, fmt: (v) => pct(v) }, { key: 'w1', label: 'Target', num: true, fmt: (v) => pct(v) },
    { key: 'dq', label: 'Order', num: true, fmt: (v, r) => (r.side ? `${r.side === 'buy' ? 'Buy' : 'Sell'} ${fmt(Math.abs(v), Math.abs(v) % 1 ? 3 : 0)}` : '–'), cls: (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '') }, { key: 'tv', label: 'Value', num: true, fmt: (v) => rs(v) }, { key: 'ch', label: 'Charges', num: true, fmt: (v) => rs(v, 2) }],
    rows, maxHeight: 0, initialSort: ['w1', -1] }));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12 plab-goal' }, srcSeg, cashIn), h('div', { class: 's12' }, k), pT.el, h('div', { class: 's12' }, read(
    'Targets are the weights on the Holdings tab (change them there, or use the Optimise tab). Holdings you own that are not in the mix are sold. 0.15% of the value is kept back for charges. Buys are rounded down to whole shares and sells rounded up, so the orders never need more cash than there is; fund units to three decimals; US shares to two decimals (fractional shares, priced in rupees).',
    'Charges for Indian shares: STT 0.1%, stamp duty 0.015% on buys, exchange fees with GST and a DP charge of Rs 15.34 per stock sold; mutual fund purchases pay 0.005% stamp duty. Selling can create a capital gains tax bill, which is not shown. This is arithmetic for learning, not a recommendation.'))));
}

// ------------------------------------------------------------------ SIP backtest
// XIRR: the yearly rate that makes the present value of all cash flows zero (bisection on dates in years).
function xirr(flows) {
  const t0 = new Date(flows[0][0]).getTime();
  const npv = (r) => flows.reduce((a, [d, v]) => a + v / Math.pow(1 + r, (new Date(d).getTime() - t0) / 31557600000), 0);
  let lo = -0.99, hi = 5;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (npv(lo) * npv(m) <= 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
async function sip(root, P, c) {
  const s0 = { amt: 5000, up: 0, ...(getLab().sip || {}) };
  const saveS = (patch) => { setLab({ sip: { ...s0, ...patch } }); rerender(); };
  const ctl = h('div', { class: 'plab-goal' }, numInput({ label: 'Every month', value: s0.amt, suffix: 'Rs', onChange: (v) => saveS({ amt: Math.max(100, v) }) }),
    numInput({ label: 'Raise it each year by (step-up)', value: +(s0.up * 100).toFixed(1), step: 1, suffix: '%', onChange: (v) => saveS({ up: Math.min(50, Math.max(0, v)) / 100 }) }));
  const D = P.A.dates, gp = E.growth(P.r), gb = E.growth(P.rb);
  // invest on the first trading day of each month, at that day's close
  const run = (g) => {
    let units = 0, inv = 0; const flows = [], val = [], invS = [];
    let lastM = '', k = 0;
    D.forEach((d, i) => {
      const m = d.slice(0, 7);
      if (m !== lastM) { const a = s0.amt * (1 + s0.up) ** Math.floor(k / 12); k++; units += a / g[i]; inv += a; flows.push([d, -a]); lastM = m; }
      val.push(units * g[i]); invS.push(inv);
    });
    flows.push([D[D.length - 1], units * g[g.length - 1]]);
    return { val, inv: invS, final: units * g[g.length - 1], invested: inv, xirr: xirr(flows), n: flows.length - 1 };
  };
  const A = run(gp), B = run(gb);
  const lump = A.invested * gp[gp.length - 1] / gp[0];
  const k = kpis([
    { l: 'Your SIP is worth', v: rs(A.final), d: `${A.n} instalments, ${rs(A.invested)} put in` },
    { l: 'Gain', v: rs(A.final - A.invested), d: spct(A.final / A.invested - 1, 1) + ' on money put in', tone: A.final >= A.invested ? 'pos' : 'neg' },
    { l: 'XIRR', v: A.xirr == null ? '–' : pct(A.xirr), d: 'yearly return on each instalment' },
    { l: 'Same SIP in NIFTY 50', v: rs(B.final), d: `XIRR ${B.xirr == null ? '–' : pct(B.xirr)}`, tone: A.final >= B.final ? 'pos' : 'neg' },
    { l: 'All the money on day one', v: rs(lump), d: `lump sum of ${rs(A.invested)} in this mix` },
  ]);
  const p1 = panel({ title: 'Value of the SIP vs money put in', sub: `${D[0]} to ${D[D.length - 1]} · first trading day of each month${s0.up ? ` · amount raised ${pct(s0.up, 0)} every 12 instalments` : ''}`, span: 12 }), c1 = chartBox('tall'); p1.body.append(c1);
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, k), p1.el, h('div', { class: 's12' }, read(
    'Each month the amount buys the portfolio at the closing value of the first trading day, with today\'s weights held throughout (the mix is rebalanced daily, as in the other tabs). XIRR is the yearly return that accounts for each instalment being invested for a different length of time, the measure fund houses report for SIPs. Taxes, exit loads and stamp duty on fund purchases are ignored. Change the window above to test other start dates.',
    'A lump sum beats a SIP when markets mostly rise after the start; a SIP does better when they fall first. Neither is better in general.'))));
  draw(c1, [line(D, A.inv, 'Money put in', c.muted, { line: { width: 1.4, dash: 'dot', color: c.muted } }), line(D, A.val, 'Your portfolio SIP', c.accent), line(D, B.val, 'NIFTY 50 SIP', c.c[0], { line: { width: 1.4, color: c.c[0] } })],
    { yaxis: { title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 } });
}

// ------------------------------------------------------------------ Goal planner
async function goal(root, P, c) {
  const g = { lump: 100000, sip: 10000, years: 10, stepUp: 0.05, target: 3000000, ...(getLab().goal || {}) };
  const save = (patch) => { setLab({ goal: { ...g, ...patch } }); rerender(); };
  const ctl = h('div', { class: 'plab-goal' },
    numInput({ label: 'Invest now', value: g.lump, suffix: 'Rs', onChange: (v) => save({ lump: Math.max(0, v) }) }),
    numInput({ label: 'Every month (SIP)', value: g.sip, suffix: 'Rs', onChange: (v) => save({ sip: Math.max(0, v) }) }),
    numInput({ label: 'Years', value: g.years, step: 1, onChange: (v) => save({ years: Math.min(40, Math.max(1, Math.round(v))) }) }),
    numInput({ label: 'SIP step-up each year', value: g.stepUp * 100, suffix: '%', onChange: (v) => save({ stepUp: Math.max(0, v) / 100 }) }),
    numInput({ label: 'Target amount', value: g.target, suffix: 'Rs', onChange: (v) => save({ target: Math.max(1, v) }) }));
  const G = E.goalSim(P.r, g);
  const prob = G.ends.filter((v) => v >= g.target).length / G.ends.length;
  const q = (p) => G.ends[Math.floor(p * (G.ends.length - 1))];
  const real = (v) => v / Math.pow(1.06, g.years);
  // SIP needed for an 80% chance, by bisection on a smaller simulation
  let lo = 0, hi = Math.max(g.target / (g.years * 12), 1000);
  const chance = (sip) => { const s = E.goalSim(P.r, { ...g, sip, paths: 1200, seed: 9 }); return s.ends.filter((v) => v >= g.target).length / s.ends.length; };
  while (chance(hi) < 0.8 && hi < 1e8) hi *= 2;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (chance(m) >= 0.8) hi = m; else lo = m; }
  const k = kpis([
    { l: 'Chance of reaching the target', v: pct(prob, 0), d: `${rs(g.target)} in ${g.years} years`, tone: prob >= 0.7 ? 'pos' : prob < 0.4 ? 'neg' : '' },
    { l: 'Middle outcome', v: rs(q(0.5)), d: `${rs(real(q(0.5)))} in today\'s money (6% inflation)` },
    { l: 'Bad case (1 in 10)', v: rs(q(0.1)), d: `good case ${rs(q(0.9))}` },
    { l: 'You put in', v: rs(G.invested), d: `gain in middle case ${rs(q(0.5) - G.invested)}` },
    { l: 'SIP for an 80% chance', v: rs(Math.ceil(hi / 100) * 100), d: 'a month, same step-up' },
  ]);
  const p1 = panel({ title: 'Range of outcomes', sub: '4,000 simulated paths', span: 12 }), c1 = chartBox('tall'); p1.body.append(c1);
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, k), p1.el,
    h('div', { class: 's12' }, read(
      `Each simulated month draws a real 21-day return of this portfolio from the ${G.nBlocks} windows in the chosen history (a block bootstrap), so bad months and good months come in the proportions seen in the past. Fees beyond fund expenses, taxes and changes in the mix are ignored.`,
      'A short history window, or one that was mostly a bull market, makes the outcomes look better than they may be. Try the "Since 2015" window.'))));
  const x = Array.from({ length: G.months + 1 }, (_, i) => i / 12);
  draw(c1, [line(x, G.p90, 'Good case (90th percentile)', withAlpha(c.pos, 0.6), { line: { width: 1, color: withAlpha(c.pos, 0.8) } }),
    line(x, G.p10, 'Bad case (10th percentile)', withAlpha(c.neg, 0.6), { fill: 'tonexty', fillcolor: withAlpha(c.accent, 0.12), line: { width: 1, color: withAlpha(c.neg, 0.8) } }),
    line(x, G.p50, 'Middle', c.accent)], { xaxis: { title: { text: 'Years' } }, yaxis: { title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 }, shapes: [hline(g.target, c.text2, 'dash')] });
}

// ------------------------------------------------------------------ Holdings check
async function intel(root, P) {
  const [cw, iv, nw] = await Promise.all([load('insights/credit_watch').catch(() => ({ rows: [] })), load('insights/iv_latest').catch(() => ({ rows: {} })), load('news').catch(() => ({ items: [] }))]);
  const C = new Map(cw.rows.map((r) => [r.s, r]));
  const last = nw.items.length ? nw.items.map((x) => x.time).sort().pop() : '';
  const cut = last ? new Date(new Date(last).getTime() - 14 * 864e5).toISOString().slice(0, 16) : '';
  const alerts = [];
  const rows = P.ids.map((id, i) => {
    const a = P.M.byId.get(id), cr = C.get(id), o = iv.rows[id] || (id === 'NIFTY50' ? iv.rows.NIFTY : null);
    const news = nw.items.filter((x) => x.time >= cut && (x.cos || []).includes(id));
    const sent = news.length ? news.reduce((s, x) => s + (x.s || 0), 0) / news.length : null;
    if (cr && (cr.flag_up || cr.flag_hi)) alerts.push(`<b>${a.name}</b>: credit warning, Merton default probability ${pct(cr.pd, 2)}${cr.flag_up ? `, up ${fmt(cr.ratio6m, 1)}× in six months` : ''}.`);
    if (o && o.rank >= 80) alerts.push(`<b>${a.name}</b>: options price unusually high volatility (IV rank ${fmt(o.rank, 0)}), often seen before results or news.`);
    if (sent != null && sent < -0.3 && news.length >= 2) alerts.push(`<b>${a.name}</b>: ${news.length} headlines in two weeks, mostly negative.`);
    if (P.per[i].mdd < -0.35) alerts.push(`<b>${a.name}</b>: fell ${pct(-P.per[i].mdd, 0)} from a peak in the chosen window.`);
    return { name: a.name, kind: a.kind, w: P.w[i], pd: cr ? cr.pd : null, dd: cr ? cr.dd : null, iv: o ? o.iv : null, rank: o ? o.rank : null, n: news.length, s: sent, head: news[0] };
  });
  const p1 = panel({ title: 'Alerts', span: 12 });
  p1.body.append(read(...(alerts.length ? alerts : ['No alerts: no credit warnings, unusual option volatility or clearly negative news for these holdings.'])));
  const p2 = panel({ title: 'Each holding today', sub: 'From the Market Today and News pages', span: 12, flush: true });
  p2.body.append(table({ columns: [{ key: 'name', label: 'Holding' }, { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v) },
    { key: 'pd', label: 'Default prob.', num: true, tip: 'Merton model, 1 year, from the credit project', fmt: (v) => (v == null ? '–' : pct(v, 2)) }, { key: 'dd', label: 'Distance to default', num: true, fmt: (v) => fmt(v) },
    { key: 'iv', label: 'Option IV', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 1) + '%') }, { key: 'rank', label: 'IV rank', num: true, fmt: (v) => fmt(v, 0) },
    { key: 'n', label: 'News (14 d)', num: true }, { key: 's', label: 'Sentiment', num: true, fmt: (v) => (v == null ? '–' : fmt(v)), cls: (v) => (v > 0.2 ? 'pos' : v < -0.2 ? 'neg' : '') },
    { key: 'head', label: 'Latest headline', nosort: true, fmt: (v) => (v ? h('a', { href: v.link, target: '_blank', rel: 'noopener' }, v.title.slice(0, 70)) : '–') }], rows, maxHeight: 0, initialSort: ['w', -1] }));
  root.append(h('div', { class: 'grid' }, p1.el, p2.el, h('div', { class: 's12' }, read('Default probabilities exist for the companies in the credit project, option data for F&O stocks, and news for companies the headline tagger recognises. Funds and gold have none of these. Sentiment runs from −1 (negative) to +1 (positive).'))));
}

// ------------------------------------------------------------------ Report
async function report(root, P) {
  const L = getLab();
  const status = h('span', { class: 'sub' });
  const go = async (kind, simple = false) => {
    status.textContent = 'Running every analysis…';
    try {
      const R = await collect(P, L);
      status.textContent = 'Writing the report…';
      const doc = simple ? (await import('../lib/report_plain.js')).plainDoc(R) : (await import('../lib/report_doc.js')).reportDoc(R);
      const stamp = simple ? `plain-${R.date}` : R.date;
      if (kind === 'pdf') {
        const { renderPDF } = await import('../lib/report_pdf.js');
        const bytes = await renderPDF(doc);
        await saveBlob(`FinZoid-portfolio-report-${stamp}.pdf`, bytes, 'application/pdf');
      } else {
        const { renderTeX } = await import('../lib/report_tex.js');
        await saveBlob(`FinZoid-portfolio-report-${stamp}.tex`, new TextEncoder().encode(renderTeX(doc)), 'application/x-tex');
      }
      status.textContent = 'Done.';
    } catch (e) { console.error(e); status.textContent = 'Could not build the report: ' + (e.message || e); }
  };
  const s = P.st;
  const pR = panel({ title: 'Portfolio report', sub: 'Two typeset PDFs: the full report with every analysis and method, or a plain-language report for anyone', span: 12,
    actions: [button('Download PDF report', () => go('pdf'), 'sm primary'), button('LaTeX source (.tex)', () => go('tex'), 'sm'),
      button('Plain-language report (PDF)', () => go('pdf', true), 'sm primary'), button('Plain-language LaTeX (.tex)', () => go('tex', true), 'sm'),
      button('Daily values (CSV)', () => { const g = E.growth(P.r), b = E.growth(P.rb); downloadCSV('finzoid-portfolio.csv', P.A.dates.map((d, i) => ({ date: d, portfolio: g[i].toFixed(4), nifty50: b[i].toFixed(4) }))); }, 'sm'), shareBtn(P)] });
  pR.body.append(h('div', { class: 'wl-bar' }, status), kpis(perfKpis(P)), read(
    `<b>Holdings:</b> ${P.names.map((n, i) => `${n} ${pct(P.w[i])}`).join(', ')}. History ${P.A.dates[0]} to ${P.A.dates[P.A.dates.length - 1]} (${P.r.length} days). Return ${pct(s.cagr)} a year against ${pct(s.bcagr)} for NIFTY 50; volatility ${pct(s.vol)}; Sharpe ${fmt(s.sharpe)}; worst fall ${pct(s.mdd)}.`,
    '<b>What the PDF contains:</b> summary and scorecard; holdings with each one\'s return and risk contribution; performance charts, trailing and calendar returns, monthly returns and the worst drawdowns; every metric (returns, risk, risk-adjusted ratios and figures against NIFTY 50); VaR and expected shortfall by four methods with a backtest; stress tests and market scenarios; volatility forecasts; a one-year outlook; the Algo Trader model view; rule signals; optimised mixes; holdings alerts; the decision list; method notes and definitions.',
    '<b>Plain-language report:</b> the same results written for someone with no finance training: what you own, how it has done, how bumpy the ride is, what a market fall would do, the range of outcomes for the next year, warning signs, how easy each holding is to sell, and the things worth looking at, in everyday words and without the technical detail.',
    'The PDF is typeset in the browser in the style of a LaTeX article (Latin Modern fonts, numbered sections, booktabs tables). The .tex file is the same report as LaTeX source: open it in Overleaf or any TeX installation to edit and compile it. Change the history window above to report a different period. Nothing is uploaded: the report is built on this device.',
    'Past data, study only, not investment advice.'));
  root.append(h('div', { class: 'grid' }, pR.el));
}

// ------------------------------------------------------------------ Liquidity
async function liq(root, P, c) {
  const lab = getLab(), V = lab.value || 1000000, part = (lab.liqPart || 10) / 100;
  const v99 = E.varAll(P.r, P.A.R, P.w, 0.99)[0].v;
  const Q = await portLiq(P, V, part, v99);
  if (!Q) { root.append(read('The liquidity file is not built yet.')); return; }
  const ctl = h('div', { class: 'plab-goal' },
    numInput({ label: 'Portfolio value (Rs)', value: V, onChange: (v) => { setLab({ value: Math.max(1000, v) }); rerender(); } }),
    numInput({ label: 'Most you trade of a day\'s volume', value: part * 100, suffix: '%', onChange: (v) => { setLab({ liqPart: Math.min(100, Math.max(1, v)) }); rerender(); } }));
  const s1 = Q.sched.find((x) => x.d === 1);
  const k = kpis([
    { l: 'Sold in one day', v: pct(s1.sold, 0), d: `at ${pct(part, 0)} of each day's volume`, tone: s1.sold < 0.9 ? 'neg' : 'pos' },
    { l: 'Days to sell everything', v: Q.maxDays == null ? '–' : Q.maxDays < 0.01 ? 'under 0.01' : fmt(Q.maxDays, 2), d: Q.worst ? `slowest: ${Q.worst.id}` : '' },
    { l: 'Cost to sell all today', v: rs(Q.costRs), d: `${pct(Q.cost, 2)} of the value: impact plus half spread` },
    { l: 'Liquidity-adjusted VaR 99%', v: rs(Q.lvarRs), d: `market VaR ${rs(Q.varRs)} + liquidity ${rs(Q.lAddRs)}` },
    { l: 'Liquidity score', v: Q.score == null ? '–' : fmt(Q.score, 0), d: 'weighted, of 100 (Indian shares)' },
  ]);
  const pT = panel({ title: 'Each holding', sub: `liquidity over the last ${Q.window} trading days to ${Q.date} · click a row for the stock's page`, span: 12, flush: true, cls: 'wrapcells' });
  const bp0 = (v) => (v == null ? '–' : fmt(v * 1e4, 0));
  pT.body.append(table({ columns: [
    { key: 'name', label: 'Holding' }, { key: 'value', label: 'Value', num: true, fmt: (v) => rs(v) },
    { key: 'adv', label: 'Traded a day, Rs cr', num: true, fmt: (v) => (v == null ? '–' : fmt(v, v < 10 ? 1 : 0)) },
    { key: 'share', label: 'Of a day\'s volume', num: true, fmt: (v) => (v == null ? '–' : pct(v, v < 0.001 ? 3 : 2)) },
    { key: 'days', label: 'Days to sell', num: true, fmt: (v, r) => (v == null ? '–' : r.kind === 'fund' ? '1–3' : v < 0.01 ? '<0.01' : fmt(v, 2)), cls: (v) => (v > 1 ? 'neg' : '') },
    { key: 'amihud', label: 'Amihud', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 3)) },
    { key: 'cs', label: 'Spread est., bp', num: true, fmt: bp0 },
    { key: 'cost', label: 'Exit cost', num: true, fmt: (v) => (v == null ? '–' : pct(v, 2)) }, { key: 'costRs', label: 'Exit cost, Rs', num: true, fmt: (v) => (v == null ? '–' : rs(v)) },
    { key: 'grade', label: 'Grade', fmt: (v, r) => (r.kind === 'stock' ? `${v} · ${fmt(r.score, 0)}` : '–'), cls: (v) => (v === 'A' || v === 'B' ? 'pos' : v === 'D' || v === 'E' ? 'neg' : '') },
  ], rows: Q.rows, maxHeight: 0, initialSort: ['days', -1], onRowClick: (r) => { if (r.kind === 'stock') location.hash = `#/stock/liq?s=${encodeURIComponent(r.id)}`; } }));
  const pS = panel({ title: 'Liquidation schedule', sub: `share of the portfolio sold after each number of days at ${pct(part, 0)} of daily volume`, span: 6 }), cS = chartBox(); pS.body.append(cS);
  const pN = panel({ title: 'What the numbers mean', span: 6 });
  const notes = Q.rows.filter((r) => r.note).map((r) => `${r.name}: ${r.note}`);
  pN.body.append(read(
    `Days to sell: the position divided by ${pct(part, 0)} of the stock's average daily traded value over the last 60 days. Desks often cap an order at 10% to 20% of the day's volume so as not to push the price.`,
    'Exit cost: the square-root law of market impact (daily volatility times the square root of the position over daily traded value, Almgren et al. 2005; Toth et al. 2011) plus half the Corwin-Schultz spread estimate. The spread estimates come from daily highs and lows and overstate the spread of very liquid stocks, so treat the cost as an upper figure.',
    'Liquidity-adjusted VaR (Bangia, Diebold, Schuermann and Stroh 1999): the historical one-day 99% VaR plus half of (average spread + 3 standard deviations of the spread) on each holding: the extra loss from selling when spreads are wide.',
    ...notes, 'See every stock and ETF ranked on the <a href="#/stock/liq">Stocks → Liquidity page</a>.'));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, k), pT.el, pS.el, pN.el));
  await draw(cS, [bars(Q.sched.map((x) => `${x.d} day${x.d > 1 ? 's' : ''}`), Q.sched.map((x) => x.sold * 100), 'Sold', c.accent, { hovertemplate: '%{x}: %{y:.1f}%<extra></extra>' })],
    { yaxis: { title: { text: '% of the portfolio' }, range: [0, 105] }, xaxis: { type: 'category' }, showlegend: false });
}

// ------------------------------------------------------------------ Signal backtest
async function sbt(root, P, c) {
  const lab = getLab();
  const S = { n: 5, ta: 'trend', ...(lab.sbt || {}) };
  const save = (p) => { setLab({ sbt: { ...S, ...p } }); rerender(); };
  const maxN = P.A.dates.length - 1;
  const N = Math.max(1, Math.min(maxN, Math.round(S.n)));
  const ctl = h('div', { class: 'plab-goal' },
    numInput({ label: 'Horizon: trading days back from today', value: N, onChange: (v) => save({ n: Math.max(1, Math.min(maxN, Math.round(v))) }) }),
    seg({ label: 'Quick pick', options: [['3', '3 days'], ['5', '5 days'], ['10', '2 weeks'], ['21', '1 month'], ['63', '3 months'], ['126', '6 months'], ['252', '1 year']].filter(([v]) => +v <= maxN), value: String(N), onChange: (v) => save({ n: +v }) }),
    seg({ label: 'Technical rules', options: [['trend', 'Trend follower'], ['swing', 'Swing trader']], value: S.ta, onChange: (v) => save({ ta: v }) }),
    numInput({ label: 'Portfolio value today (Rs)', value: lab.value || 1000000, onChange: (v) => { setLab({ value: Math.max(1000, v) }); rerender(); } }));
  const { signalBacktest } = await import('../lib/sigbt.js');
  const B = await signalBacktest(P, lab, N, S.ta);
  if (!B) { root.append(read('Not enough history for this horizon.')); return; }
  const H = B.plans.hold, A = B.plans.auto, T2 = B.plans.tech;
  const best = [H, A, T2].slice().sort((x, y) => y.pnl - x.pnl)[0];
  const k = kpis([
    { l: `Portfolio on ${B.dates[0]}`, v: rs(B.start), d: `${B.N} trading day${B.N > 1 ? 's' : ''} ago, same holdings as today` },
    { l: 'Hold everything', v: (H.pnl >= 0 ? '+' : '') + rs(H.pnl), d: `${spct(H.ret, 2)} · worth ${rs(H.end)} today`, tone: H.pnl >= 0 ? 'pos' : 'neg' },
    { l: 'Automated trading system', v: (A.pnl >= 0 ? '+' : '') + rs(A.pnl), d: `${spct(A.ret, 2)} · ${A.trades} trades, charges ${rs(A.charges)}`, tone: A.pnl >= 0 ? 'pos' : 'neg' },
    { l: 'Technical analysis', v: (T2.pnl >= 0 ? '+' : '') + rs(T2.pnl), d: `${spct(T2.ret, 2)} · ${T2.trades} trades, charges ${rs(T2.charges)}`, tone: T2.pnl >= 0 ? 'pos' : 'neg' },
    { l: 'Best over this horizon', v: best.name.replace(/ \(.*\)/, ''), d: `${rs(best.pnl - H.pnl)} vs holding` },
  ]);
  const pC = panel({ title: 'Value of the portfolio under each plan', sub: `${B.dates[0]} to ${B.dates[B.dates.length - 1]} · net of charges`, span: 12 }), cC = chartBox(); pC.body.append(cC);
  const pT = panel({ title: 'Net profit or loss by holding', sub: 'from the start of the horizon to today, after charges · the last two columns are today\'s readings for the next session', span: 12, flush: true, cls: 'wrapcells' });
  const nb = (s) => String(s).replace(/ /g, '\u00a0').replace(/-/g, '\u2011');
  const srs = (x) => nb(`${x >= 0 ? '+' : '−'}${rs(Math.abs(x))}`);
  const pnlCol = (key, label) => ({ key, label, num: true, fmt: (v, r) => srs(v - r.start), cls: (v, r) => (v - r.start >= 0 ? 'pos' : 'neg') });
  pT.body.append(table({ columns: [
    { key: 'name', label: 'Holding' }, { key: 'start', label: 'Value at start', num: true, fmt: (v) => nb(rs(v)) },
    pnlCol('hold', 'Hold'), pnlCol('auto', 'Automated system'), pnlCol('tech', 'Technical'),
    { key: 'la', label: 'Automated system now', nosort: true, fmt: (v, r) => (r.last.auto ? `${r.last.auto.v}: ${r.last.auto.why}` : '–') },
    { key: 'lt', label: 'Technical now', nosort: true, fmt: (v, r) => (r.last.tech ? `${r.last.tech.v}: ${r.last.tech.why}` : '–') },
  ], rows: B.per, maxHeight: 0, initialSort: ['start', -1] }));
  const log = [...A.log.map((x) => ({ ...x, plan: 'Automated' })), ...T2.log.map((x) => ({ ...x, plan: 'Technical' }))].sort((a, b) => (a.d < b.d ? 1 : -1));
  const pL = panel({ title: `Trades (${log.length})`, sub: 'each decision is made after a close and carried out at the next close', span: 12, flush: true, cls: 'wrapcells',
    actions: [button('Download (CSV)', () => downloadCSV('finzoid-signal-backtest.csv', log.map((x) => ({ date: x.d, plan: x.plan, holding: x.id, action: x.act, value: Math.round(x.value), price: x.px.toFixed(2), reason: x.why }))), 'sm')] });
  pL.body.append(log.length ? table({ columns: [{ key: 'd', label: 'Date', fmt: (v) => nb(v) }, { key: 'plan', label: 'Plan' }, { key: 'name', label: 'Holding' }, { key: 'act', label: 'Action', cls: (v) => (v === 'Buy' ? 'pos' : 'neg') },
    { key: 'value', label: 'Value', num: true, fmt: (v) => nb(rs(v)) }, { key: 'px', label: 'Price', num: true, fmt: (v) => fmt(v, 2) }, { key: 'why', label: 'Why', nosort: true }], rows: log, maxHeight: 420 }) : read('No trades: both plans kept every holding as it was.'));
  const cov = B.per.filter((r) => r.hasModel).reduce((a, r) => a + r.start, 0) / B.start;
  const pN = panel({ title: 'How the two plans decide', span: 12 });
  pN.body.append(read(
    '<b>Automated trading system.</b> The FinZoid Algo Trader\'s machine-learning rank of each NIFTY 100 stock, plus news sentiment (the stock\'s own headlines over five days, and the market\'s news tone), the stock\'s trend, a volatility check (holding halved when its price swings are 1.5 times normal), the market regime (holding halved while NIFTY 50 is below its 200-day average) and a stop-loss 3 ATRs below the entry price. A strong combined reading keeps or buys back the full holding; a weak one sells it to cash. ' + `The model rank covers ${pct(cov, 0)} of this portfolio${cov < 1 ? '; other holdings are judged on the remaining parts' : ''}. Ranks are published ${5} trading days late, so the newest days reuse the latest published rank (${B.modelAsof || '–'}). News sentiment is available from ${B.newsFrom || '–'}; earlier days use the other parts only.`,
    `<b>Technical analysis.</b> The ${S.ta === 'trend' ? 'trend follower' : 'swing trader'} rules of the Signals tab, applied day by day on prices only: ${S.ta === 'trend' ? 'sell on a downtrend (below the 50- and 200-day averages), a close below the chandelier stop, or a fall past the stop-loss from your buy price; reduce when a holding is above the weight cap; buy back in an uptrend with RSI below 70' : 'buy pull-backs inside uptrends (RSI below 35 above the 200-day average); reduce when RSI is above 70 or the price is above the upper Bollinger band'}.`,
    'Both start from today\'s holdings as they stood at the start of the horizon (the same number of shares), so "Hold" is what those shares really did. Decisions use data up to each close and are carried out at the next close. Charges are 0.17% of each trade (STT, stamp duty, exchange fees, GST and slippage); mutual fund switches are free here, and cash earns 6.5% a year. Short horizons hold very few decisions, so the result says little about which plan is better; it shows what following them would have done. Not investment advice.'));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, k), pC.el, pT.el, pL.el, pN.el));
  await draw(cC, [line(B.dates, H.eq, 'Hold everything', c.muted), line(B.dates, A.eq, 'Automated trading system', c.accent), line(B.dates, T2.eq, 'Technical analysis', c.c[0])],
    { yaxis: { title: { text: 'Rs' }, tickformat: ',.0f' }, xaxis: { type: B.N <= 30 ? 'category' : 'date' }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
}
