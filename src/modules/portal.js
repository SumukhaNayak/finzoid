// Data Portal: clean, ready-to-download Indian market data for students and analysts.
// Prices, returns, annualised statistics, modelled volatility, futures, option chains and a full-market snapshot.
import { h, panel, chartBox, kpis, slider, seg, select, check, button, table, read, debounce, numInput } from '../lib/ui.js';
import { draw, colors, line, thin, bars, dots, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import * as M from '../lib/math.js';
import { bsCall, bsPut } from '../lib/valuation.js';
import { fmt, pct, spct, int } from '../lib/format.js';
import { saveText } from '../lib/native.js';
import { mf, capm, api } from './portal2.js';

export const meta = {
  title: 'Data Portal',
  sub: 'Clean Indian market data in the shape you need: prices, returns, annualised statistics, modelled volatility, futures and option chains. Download as CSV or JSON.',
  tabs: [['builder', 'Prices and returns'], ['stats', 'Summary statistics'], ['vol', 'Volatility models'], ['fo', 'Futures and options'], ['market', 'Full market today'], ['mf', 'Mutual funds'], ['capm', 'Beta and alpha'], ['api', 'API and Python'], ['guide', 'Formulas and sources']],
};

export async function render(root, tab, params = {}) {
  return { builder, stats, vol, fo, market, guide, mf, capm, api }[tab](root, params);
}

// ------------------------------------------------------------------ data helpers
const P = (n) => load('portal/' + n);
const pxCache = new Map();
async function series(t) {
  if (!pxCache.has(t)) {
    pxCache.set(t, Promise.all([P('px/' + t), P('cal')]).then(([r, cal]) => {
      const n = r.c.length, d = cal.slice(r.s, r.s + n);
      // adjusted OHLC: scale raw prices by adjusted close / close (splits and dividends)
      const f = r.c.map((c, i) => (c && r.a[i] ? r.a[i] / c : null));
      const adj = (arr) => arr.map((x, i) => (x != null && f[i] != null ? x * f[i] : null));
      return { t, d, o: r.o, hi: r.h, lo: r.l, c: r.c, a: r.a, v: r.v, ao: adj(r.o), ah: adj(r.h), al: adj(r.l) };
    }));
  }
  return pxCache.get(t);
}
const ANN = { D: 252, W: 52, M: 12 };
const FREQ = [['D', 'Daily'], ['W', 'Weekly'], ['M', 'Monthly']];

function weekKey(ds) { // Monday of the week
  const d = new Date(ds + 'T00:00:00Z'); const wd = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - wd); return d.toISOString().slice(0, 10);
}
// Resample one series to D/W/M within [from, to]. Returns rows of {d,o,h,l,c,a,v}.
function resample(s, freq, from, to) {
  const out = [];
  let cur = null, key = null;
  for (let i = 0; i < s.d.length; i++) {
    const ds = s.d[i];
    if (ds < from || ds > to || s.c[i] == null) continue;
    const k = freq === 'D' ? ds : freq === 'W' ? weekKey(ds) : ds.slice(0, 7);
    if (k !== key) {
      if (cur) out.push(cur);
      key = k; cur = { d: ds, o: s.o[i], h: s.hi[i], l: s.lo[i], c: s.c[i], a: s.a[i], v: s.v[i] };
    } else {
      cur.d = ds; cur.c = s.c[i]; cur.a = s.a[i];
      if (s.hi[i] != null) cur.h = cur.h == null ? s.hi[i] : Math.max(cur.h, s.hi[i]);
      if (s.lo[i] != null) cur.l = cur.l == null ? s.lo[i] : Math.min(cur.l, s.lo[i]);
      if (s.v[i] != null) cur.v = (cur.v || 0) + s.v[i];
    }
  }
  if (cur) out.push(cur);
  return out;
}

// Date formats students ask for
const DFMT = [['iso', 'YYYY-MM-DD'], ['dmy', 'DD-MM-YYYY'], ['dmys', 'DD/MM/YYYY'], ['mdy', 'MM/DD/YYYY']];
function fdate(ds, f) {
  const [y, m, d] = ds.split('-');
  if (!d) return f === 'iso' ? ds : `${m}-${y}`;
  return f === 'dmy' ? `${d}-${m}-${y}` : f === 'dmys' ? `${d}/${m}/${y}` : f === 'mdy' ? `${m}/${d}/${y}` : ds;
}

const saveFile = (name, text, type) => saveText(name, text, type);
function toCSV(cols, rows) {
  const esc = (v) => (v === null || v === undefined || (typeof v === 'number' && !isFinite(v)) ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return '\ufeff' + [cols.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
}
function downloadBox(getData, base) {
  // getData() -> {cols, rows}
  return h('div', { class: 'row-flex' },
    button('Download CSV', () => { const { cols, rows } = getData(); saveFile(base() + '.csv', toCSV(cols, rows), 'text/csv;charset=utf-8'); }),
    button('Download JSON', () => { const { cols, rows } = getData(); saveFile(base() + '.json', JSON.stringify(rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? null]))), null, 1), 'application/json'); }, 'ghost'));
}
const SRC_NOTE = 'Sources: NSE public archives (bhavcopy, index lists) and Yahoo Finance. Cleaned and arranged by FinZoid. For study and research; the underlying data belongs to its owners.';

// Searchable ticker picker. Returns element with .get() -> array of tickers.
function picker(universe, initial, onChange, { single = false } = {}) {
  const sel = new Set(initial);
  const q = h('input', { type: 'search', placeholder: 'Search ticker or company…', 'aria-label': 'Search' });
  const list = h('div', { class: 'pick-list' });
  const count = h('span', { class: 'faint' });
  const draw_ = () => {
    const s = q.value.trim().toLowerCase();
    list.innerHTML = '';
    let groups = {};
    universe.filter((u) => !s || u.t.toLowerCase().includes(s) || u.n.toLowerCase().includes(s)).forEach((u) => { (groups[u.g] ||= []).push(u); });
    for (const [g, us] of Object.entries(groups)) {
      list.append(h('div', { class: 'pick-g' }, g));
      us.forEach((u) => {
        const inp = h('input', { type: single ? 'radio' : 'checkbox', name: single ? 'pick1' : null, checked: sel.has(u.t) });
        inp.addEventListener('change', () => {
          if (single) { sel.clear(); sel.add(u.t); } else inp.checked ? sel.add(u.t) : sel.delete(u.t);
          count.textContent = single ? '' : `${sel.size} chosen`; onChange([...sel]);
        });
        list.append(h('label', { class: 'pick-i', title: `${u.n} · ${u.s} · data from ${u.from}` }, inp, h('b', {}, u.t), h('span', {}, u.n)));
      });
    }
    count.textContent = single ? '' : `${sel.size} chosen`;
  };
  q.addEventListener('input', debounce(draw_, 80));
  const quick = single ? null : h('div', { class: 'row-flex' },
    button('Indices', () => { sel.clear(); universe.filter((u) => u.g === 'Index').forEach((u) => sel.add(u.t)); draw_(); onChange([...sel]); }, 'sm ghost'),
    button('All NIFTY 100', () => { universe.filter((u) => u.g === 'NIFTY 100').forEach((u) => sel.add(u.t)); draw_(); onChange([...sel]); }, 'sm ghost'),
    button('Clear', () => { sel.clear(); draw_(); onChange([]); }, 'sm ghost'), count);
  draw_();
  const el = h('div', { class: 'picker' }, q, quick, list);
  el.get = () => [...sel];
  return el;
}
function dateInput(label, value, onChange) {
  const i = h('input', { type: 'date', value, 'aria-label': label });
  i.addEventListener('change', () => onChange(i.value));
  return h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, label)), i);
}

// ------------------------------------------------------------------ 1. Prices and returns builder
async function builder(root, params = {}) {
  const [uni, cal] = await Promise.all([P('universe'), P('cal')]);
  const U = uni.series;
  const last = cal[cal.length - 1];
  const want = params.t && U.some((u) => u.t === params.t) ? [...new Set([params.t, 'NIFTY50'])] : null;
  const st = { tick: want || ['NIFTY50', 'RELIANCE', 'HDFCBANK', 'INFY'], from: '2021-01-01', to: last, freq: 'D',
    fields: { c: false, a: true, ohlc: false, v: false, r: true, lr: false, cum: false }, layout: 'wide', df: 'iso', dec: 6, dropNA: false };
  const k = kpis([]);
  const pPick = panel({ title: 'Choose series', sub: `${U.length} series · ${cal[0]} to ${last}`, badge: 'live', span: 4 });
  pPick.body.append(picker(U, st.tick, (t) => { st.tick = t; upd(); }));
  const pOpt = panel({ title: 'Shape the dataset', badge: 'live', span: 8 });
  const F = (key, label, tip) => check({ label, value: st.fields[key], onChange: (v) => { st.fields[key] = v; upd(); } });
  pOpt.body.append(
    h('div', { class: 'controls row' },
      dateInput('From', st.from, (v) => { st.from = v; upd(); }), dateInput('To', st.to, (v) => { st.to = v; upd(); }),
      seg({ label: 'Frequency', options: FREQ, value: st.freq, onChange: (v) => { st.freq = v; upd(); } }),
      seg({ label: 'Layout', options: [['wide', 'Wide (one column per series)'], ['long', 'Long (one row per date and series)']], value: st.layout, onChange: (v) => { st.layout = v; upd(); } })),
    h('div', { class: 'ctl-l', style: { marginTop: '12px' } }, h('span', {}, 'Columns')),
    h('div', { class: 'row-flex' }, F('a', 'Adjusted close'), F('c', 'Close (unadjusted)'), F('ohlc', 'Open, high, low'), F('v', 'Volume'), F('r', 'Simple return'), F('lr', 'Log return'), F('cum', 'Cumulative return')),
    h('div', { class: 'controls row', style: { marginTop: '10px' } },
      select({ label: 'Date format', options: DFMT, value: st.df, onChange: (v) => { st.df = v; upd(); } }),
      select({ label: 'Decimals for returns', options: [[4, '4'], [6, '6'], [8, '8']], value: st.dec, onChange: (v) => { st.dec = +v; upd(); } }),
      check({ label: 'Keep only dates where every series has data', value: st.dropNA, onChange: (v) => { st.dropNA = v; upd(); } })),
    h('p', { class: 'desc', html: 'Returns use the <b>adjusted close</b>, so splits, bonuses and dividends do not show up as fake jumps. Weekly data uses the last trading day of each week, monthly the last trading day of each month. Open, high and low within a week or month are the first open, highest high and lowest low.' }));
  const pPrev = panel({ title: 'Preview', sub: 'first 12 rows', badge: 'live', span: 12, flush: true });
  const prevBox = h('div'); pPrev.body.append(prevBox);
  const dl = h('div'); pPrev.actions.append(dl);
  const pChart = panel({ title: 'Growth of Rs 100', sub: 'adjusted close, rebased at the start date', badge: 'live', span: 12 });
  const c1 = chartBox(); pChart.body.append(c1);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pPick.el, pOpt.el, pPrev.el, pChart.el), h('p', { class: 'desc' }, SRC_NOTE)));

  let built = { cols: [], rows: [] };
  const upd = debounce(async () => {
    if (!st.tick.length) { k.update([{ l: 'Choose at least one series', v: '–' }]); prevBox.innerHTML = ''; return; }
    const S = await Promise.all(st.tick.map(series));
    const R = S.map((s) => resample(s, st.freq, st.from, st.to));
    // per-series columns
    const cols1 = [];
    if (st.fields.ohlc) cols1.push(['open', (r) => r.o], ['high', (r) => r.h], ['low', (r) => r.l]);
    if (st.fields.c) cols1.push(['close', (r) => r.c]);
    if (st.fields.a) cols1.push(['adj_close', (r) => r.a]);
    if (st.fields.v) cols1.push(['volume', (r) => r.v]);
    const rd = (x) => (x == null || !isFinite(x) ? null : +x.toFixed(st.dec));
    R.forEach((rows) => {
      let base = null;
      rows.forEach((r, i) => {
        const p = i ? rows[i - 1].a : null;
        r.r = p && r.a ? r.a / p - 1 : null; r.lr = p && r.a ? Math.log(r.a / p) : null;
        if (base == null && r.a) base = r.a; r.cum = base && r.a ? r.a / base - 1 : null;
      });
    });
    if (st.fields.r) cols1.push(['return', (r) => rd(r.r)]);
    if (st.fields.lr) cols1.push(['log_return', (r) => rd(r.lr)]);
    if (st.fields.cum) cols1.push(['cum_return', (r) => rd(r.cum)]);
    if (!cols1.length) { k.update([{ l: 'Tick at least one column', v: '–' }]); return; }
    const maps = R.map((rows) => new Map(rows.map((r) => [r.d, r])));
    let dates = [...new Set(R.flatMap((rows) => rows.map((r) => r.d)))].sort();
    if (st.freq !== 'D') { // align by period key, label with the latest date in the period
      const key = (d) => (st.freq === 'W' ? weekKey(d) : d.slice(0, 7));
      const byKey = new Map();
      R.forEach((rows, j) => rows.forEach((r) => { const kk = key(r.d); if (!byKey.has(kk)) byKey.set(kk, { d: r.d, v: [] }); const e = byKey.get(kk); if (r.d > e.d) e.d = r.d; e.v[j] = r; }));
      const ks = [...byKey.keys()].sort();
      dates = ks.map((kk) => byKey.get(kk).d);
      maps.forEach((m, j) => { m.clear(); ks.forEach((kk) => { const e = byKey.get(kk); if (e.v[j]) m.set(e.d, e.v[j]); }); });
    }
    if (st.dropNA) dates = dates.filter((d) => maps.every((m) => m.has(d) && m.get(d).a != null));
    let cols, rows;
    if (st.layout === 'wide') {
      cols = ['date', ...st.tick.flatMap((t) => cols1.map(([c]) => (cols1.length === 1 ? t : `${t}_${c}`)))];
      rows = dates.map((d) => [fdate(d, st.df), ...maps.flatMap((m) => cols1.map(([, f]) => (m.has(d) ? f(m.get(d)) : null)))]);
    } else {
      cols = ['date', 'ticker', ...cols1.map(([c]) => c)];
      rows = [];
      dates.forEach((d) => maps.forEach((m, j) => { if (m.has(d)) rows.push([fdate(d, st.df), st.tick[j], ...cols1.map(([, f]) => f(m.get(d)))]); }));
    }
    built = { cols, rows };
    k.update([
      { l: 'Rows', v: int(rows.length) }, { l: 'Columns', v: String(cols.length) },
      { l: 'Period', v: dates.length ? `${((new Date(dates[dates.length - 1]) - new Date(dates[0])) / 3.156e10).toFixed(1)} years` : '–', d: dates.length ? `${dates[0]} to ${dates[dates.length - 1]}` : '' },
      { l: 'Missing cells', v: int(rows.reduce((s, r) => s + r.filter((x) => x == null).length, 0)), tip: 'Blank where a series had no trading or was not yet listed' },
    ]);
    prevBox.innerHTML = '';
    prevBox.append(table({ columns: cols.map((c, i) => ({ key: i, label: c, num: i > 0 && c !== 'ticker', nosort: true, fmt: (v) => (v == null ? '' : typeof v === 'number' ? (Math.abs(v) < 1 && v !== 0 ? v.toFixed(Math.min(st.dec, 6)) : v.toLocaleString('en-IN', { maximumFractionDigits: 4 })) : v) })), rows: rows.slice(0, 12).map((r) => Object.assign({}, r)), maxHeight: 0 }));
    dl.innerHTML = '';
    dl.append(downloadBox(() => built, () => `finzoid_${st.freq === 'D' ? 'daily' : st.freq === 'W' ? 'weekly' : 'monthly'}_${st.tick.length === 1 ? st.tick[0] : st.tick.length + 'series'}_${st.from}_${st.to}`));
    const c = colors();
    draw(c1, R.slice(0, 12).map((rows, j) => {
      const b = rows.find((r) => r.a)?.a;
      return thin(rows.map((r) => r.d), rows.map((r) => (r.a && b ? (100 * r.a) / b : null)), st.tick[j], c.c[j % 8]);
    }), { yaxis: { title: { text: 'Rs (start = 100)' } }, hovermode: 'x unified' });
  }, 120);
  upd();
}

// ------------------------------------------------------------------ 2. Summary statistics
function statsFor(rets, bench, ann, rf) {
  const n = rets.length;
  if (n < 10) return null;
  const mu = M.mean(rets), sd = M.std(rets);
  const growth = rets.reduce((g, r) => g * (1 + r), 1);
  const years = n / ann;
  let peak = 1, g = 1, mdd = 0;
  rets.forEach((r) => { g *= 1 + r; peak = Math.max(peak, g); mdd = Math.min(mdd, g / peak - 1); });
  const down = rets.filter((r) => r < rf / ann);
  const dsd = Math.sqrt(down.reduce((s, r) => s + (r - rf / ann) ** 2, 0) / n);
  const m3 = rets.reduce((s, r) => s + (r - mu) ** 3, 0) / n, m4 = rets.reduce((s, r) => s + (r - mu) ** 4, 0) / n;
  const varp = M.variance(rets, 0);
  let beta = null, rho = null;
  if (bench) {
    const b = bench, mb = M.mean(b);
    let cov = 0, vb = 0; for (let i = 0; i < n; i++) { cov += (rets[i] - mu) * (b[i] - mb); vb += (b[i] - mb) ** 2; }
    beta = cov / vb; rho = M.corr(rets, b);
  }
  const sorted = rets.slice().sort((a, b) => a - b);
  return {
    n, cagr: growth ** (1 / years) - 1, amean: mu * ann, vol: sd * Math.sqrt(ann),
    sharpe: (mu * ann - rf) / (sd * Math.sqrt(ann)), sortino: (mu * ann - rf) / (dsd * Math.sqrt(ann)),
    mdd, beta, rho, skew: m3 / varp ** 1.5, kurt: m4 / varp ** 2 - 3,
    var95: -M.sortedQuantile(sorted, 0.05), worst: sorted[0], best: sorted[n - 1], total: growth - 1,
  };
}
async function stats(root) {
  const [uni, cal] = await Promise.all([P('universe'), P('cal')]);
  const U = uni.series, last = cal[cal.length - 1];
  const st = { tick: ['NIFTY50', 'GOLDBEES', 'RELIANCE', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS', 'ITC', 'LT', 'SBIN', 'BHARTIARTL', 'HINDUNILVR', 'BAJFINANCE', 'MARUTI', 'SUNPHARMA', 'TATASTEEL'].filter((t) => U.some((u) => u.t === t)), from: '2020-01-01', to: last, freq: 'D', rf: 0.065 };
  const pPick = panel({ title: 'Choose series', badge: 'live', span: 4 });
  pPick.body.append(picker(U, st.tick, (t) => { st.tick = t; upd(); }));
  const pOpt = panel({ title: 'Settings', badge: 'live', span: 8 });
  pOpt.body.append(h('div', { class: 'controls row' },
    dateInput('From', st.from, (v) => { st.from = v; upd(); }), dateInput('To', st.to, (v) => { st.to = v; upd(); }),
    seg({ label: 'Returns measured', options: FREQ, value: st.freq, onChange: (v) => { st.freq = v; upd(); } }),
    slider({ label: 'Risk-free rate (for Sharpe and Sortino)', min: 0, max: 0.1, step: 0.0025, value: st.rf, fmt: (v) => pct(v, 2), onInput: (v) => { st.rf = v; upd(); } })),
  h('p', { class: 'desc', html: '<b>Two kinds of annual return are shown on purpose.</b> CAGR is what an investor actually earned per year (compounded). The arithmetic mean × periods per year is what most assignments ask for and what mean–variance models use. It is always higher than CAGR when returns vary, by about half the variance. Volatility is the standard deviation of returns × √(periods per year): √252 daily, √52 weekly, √12 monthly. Beta and correlation are against NIFTY 50 on the same dates.' }));
  const pT = panel({ title: 'Statistics', badge: 'live', span: 12, flush: true });
  const tb = h('div'); pT.body.append(tb);
  const dl = h('div'); pT.actions.append(dl);
  const pS = panel({ title: 'Risk and return', sub: 'annualised volatility vs CAGR', badge: 'live', span: 6 });
  const c1 = chartBox('tall'); pS.body.append(c1);
  const pC = panel({ title: 'Correlation matrix', sub: 'up to 25 series', badge: 'live', span: 6 });
  const c2 = chartBox('tall'); pC.body.append(c2);
  const dlc = h('div'); pC.actions.append(dlc);
  root.append(h('div', { class: 'stack' }, h('div', { class: 'grid' }, pPick.el, pOpt.el, pT.el, pS.el, pC.el),
    h('p', { class: 'desc' }, 'Sharpe (1966) ratio; Sortino and van der Meer (1991) downside deviation; beta from the CAPM of Sharpe (1964), Lintner (1965) and Mossin (1966). Implementation: Sumukha K Nayak. ' + SRC_NOTE)));
  let out = [], corrOut = null;
  const upd = debounce(async () => {
    if (!st.tick.length) { tb.innerHTML = ''; return; }
    const S = await Promise.all([...new Set(['NIFTY50', ...st.tick])].map(series));
    const by = Object.fromEntries(S.map((s) => [s.t, resample(s, st.freq, st.from, st.to)]));
    const retMap = (rows) => { const m = new Map(); for (let i = 1; i < rows.length; i++) if (rows[i].a && rows[i - 1].a) m.set(st.freq === 'D' ? rows[i].d : st.freq === 'W' ? weekKey(rows[i].d) : rows[i].d.slice(0, 7), rows[i].a / rows[i - 1].a - 1); return m; };
    const RM = Object.fromEntries(Object.entries(by).map(([t, rows]) => [t, retMap(rows)]));
    const ann = ANN[st.freq];
    out = st.tick.map((t) => {
      const m = RM[t], b = RM.NIFTY50, keys = [...m.keys()];
      const both = keys.filter((x) => b.has(x));
      const s = statsFor(keys.map((x) => m.get(x)), null, ann, st.rf);
      if (!s) return { t, n: 0 };
      const sb = statsFor(both.map((x) => m.get(x)), both.map((x) => b.get(x)), ann, st.rf);
      const u = U.find((x) => x.t === t);
      return { t, name: u?.n, sector: u?.s, ...s, beta: sb?.beta, rho: sb?.rho, from: by[t][0]?.d, to: by[t][by[t].length - 1]?.d };
    }).filter((r) => r.n);
    const P2 = (v) => pct(v, 2), F2 = (v) => fmt(v, 2);
    const cols = [
      { key: 't', label: 'Ticker' }, { key: 'sector', label: 'Sector', cls: 'wrap' },
      { key: 'cagr', label: 'CAGR', num: true, fmt: P2, cls: (v) => (v >= 0 ? 'pos' : 'neg') },
      { key: 'amean', label: 'Mean × N', num: true, fmt: P2, tip: 'Arithmetic mean return × periods per year' },
      { key: 'vol', label: 'Volatility', num: true, fmt: P2 }, { key: 'sharpe', label: 'Sharpe', num: true, fmt: F2 },
      { key: 'sortino', label: 'Sortino', num: true, fmt: F2 }, { key: 'mdd', label: 'Max drawdown', num: true, fmt: P2 },
      { key: 'beta', label: 'Beta', num: true, fmt: F2 }, { key: 'rho', label: 'Corr NIFTY', num: true, fmt: F2 },
      { key: 'skew', label: 'Skew', num: true, fmt: F2 }, { key: 'kurt', label: 'Excess kurtosis', num: true, fmt: F2 },
      { key: 'var95', label: 'VaR 95% (1 period)', num: true, fmt: P2 }, { key: 'worst', label: 'Worst', num: true, fmt: P2 },
      { key: 'best', label: 'Best', num: true, fmt: P2 }, { key: 'n', label: 'Obs.', num: true, fmt: int },
    ];
    tb.innerHTML = '';
    tb.append(table({ columns: cols, rows: out, maxHeight: 460, initialSort: ['sharpe', -1] }));
    const fcols = ['ticker', 'name', 'sector', 'from', 'to', 'observations', 'cagr', 'arithmetic_mean_annualised', 'volatility_annualised', 'sharpe', 'sortino', 'max_drawdown', 'beta_vs_nifty50', 'corr_vs_nifty50', 'skewness', 'excess_kurtosis', 'hist_var95_one_period', 'worst_period', 'best_period', 'total_return'];
    dl.innerHTML = ''; dl.append(downloadBox(() => ({ cols: fcols, rows: out.map((r) => [r.t, r.name, r.sector, r.from, r.to, r.n, r.cagr, r.amean, r.vol, r.sharpe, r.sortino, r.mdd, r.beta, r.rho, r.skew, r.kurt, r.var95, r.worst, r.best, r.total].map((v) => (typeof v === 'number' ? +v.toFixed(6) : v))) }), () => `finzoid_stats_${st.freq}_${st.from}_${st.to}`));
    const c = colors();
    draw(c1, [dots(out.map((r) => r.vol * 100), out.map((r) => r.cagr * 100), 'Series', c.accent, { text: out.map((r) => r.t), mode: 'markers+text', textposition: 'top center', textfont: { size: 9.5, color: c.muted }, hovertemplate: '%{text}<br>Vol %{x:.1f}%<br>CAGR %{y:.1f}%<extra></extra>' })],
      { xaxis: { title: { text: 'Annualised volatility (%)' } }, yaxis: { title: { text: 'CAGR (%)' } }, showlegend: false });
    // correlation matrix on common dates
    const T = st.tick.slice(0, 25);
    const keys = [...RM[T[0]].keys()].filter((x) => T.every((t) => RM[t].has(x)));
    const C = T.map((a) => T.map((b) => M.corr(keys.map((x) => RM[a].get(x)), keys.map((x) => RM[b].get(x)))));
    corrOut = { cols: ['ticker', ...T], rows: T.map((a, i) => [a, ...C[i].map((v) => +v.toFixed(4))]) };
    draw(c2, [{ type: 'heatmap', z: C, x: T, y: T, zmin: -1, zmax: 1, colorscale: [[0, c.c[0]], [0.5, c.panel2], [1, c.accent]], hovertemplate: '%{y} / %{x}: %{z:.2f}<extra></extra>', colorbar: { thickness: 10, tickfont: { color: c.muted } } }],
      { yaxis: { autorange: 'reversed' }, margin: { l: 80, b: 80 } });
    dlc.innerHTML = ''; dlc.append(button('CSV', () => saveFile('finzoid_correlation.csv', toCSV(corrOut.cols, corrOut.rows), 'text/csv'), 'sm'));
  }, 150);
  upd();
}

// ------------------------------------------------------------------ 3. Volatility models
function rollStd(r, w) { return r.map((_, i) => (i + 1 < w ? null : M.std(r.slice(i + 1 - w, i + 1).filter((x) => x != null)))); }
function rollMean(x, w) { return x.map((_, i) => { if (i + 1 < w) return null; const s = x.slice(i + 1 - w, i + 1).filter((v) => v != null && isFinite(v)); return s.length > w * 0.8 ? M.mean(s) : null; }); }
function ewma(r, lam) { let v = null; const out = []; const seed = M.variance(r.slice(0, Math.min(60, r.length)).filter((x) => x != null)); r.forEach((x) => { v = v == null ? seed : lam * v + (1 - lam) * x * x; out.push(Math.sqrt(v)); }); return out; }
function garchFit(r) {
  // GARCH(1,1) by maximum likelihood with variance targeting (Bollerslev 1986; Engle and Mezrich 1996)
  const x = r.filter((v) => v != null); const mu = M.mean(x); const e = x.map((v) => v - mu);
  const s2 = M.variance(e, 0);
  const nll = (a, b) => { if (a <= 0 || b <= 0 || a + b >= 0.9995) return Infinity; const w = s2 * (1 - a - b); let v = s2, L = 0; for (const z of e) { L += Math.log(v) + (z * z) / v; v = w + a * z * z + b * v; } return 0.5 * L; };
  let best = [0.08, 0.9], bl = Infinity;
  for (let a = 0.01; a <= 0.3; a += 0.01) for (let b = 0.6; b < 0.995; b += 0.01) { const l = nll(a, b); if (l < bl) { bl = l; best = [a, b]; } }
  let [a, b] = best, step = 0.005;
  for (let it = 0; it < 80 && step > 1e-5; it++) {
    let moved = false;
    for (const [da, db] of [[step, 0], [-step, 0], [0, step], [0, -step]]) { const l = nll(a + da, b + db); if (l < bl) { bl = l; a += da; b += db; moved = true; } }
    if (!moved) step /= 2;
  }
  const w = s2 * (1 - a - b); let v = s2; const path = [];
  for (const z of e) { path.push(Math.sqrt(v)); v = w + a * z * z + b * v; }
  return { a, b, w, persist: a + b, halfLife: Math.log(0.5) / Math.log(a + b), longRun: Math.sqrt(s2), path, next: Math.sqrt(v) };
}
async function vol(root, params = {}) {
  const [uni, cal] = await Promise.all([P('universe'), P('cal')]);
  const U = uni.series.filter((u) => u.t !== 'INDIAVIX'), last = cal[cal.length - 1];
  const st = { t: params.t && U.some((u) => u.t === params.t) ? params.t : 'NIFTY50', from: '2019-01-01', to: last, w: 21, lam: 0.94, show: { cc: true, ewma: true, garch: true, pk: false, gk: false, rs: false, yz: true } };
  const k = kpis([]);
  const pPick = panel({ title: 'Choose one series', badge: 'live', span: 4 });
  pPick.body.append(picker(U, [st.t], (t) => { st.t = t[0]; upd(); }, { single: true }));
  const pOpt = panel({ title: 'Models', badge: 'live', span: 8 });
  const S_ = (key, label) => check({ label, value: st.show[key], onChange: (v) => { st.show[key] = v; upd(); } });
  pOpt.body.append(h('div', { class: 'controls row' },
    dateInput('From', st.from, (v) => { st.from = v; upd(); }), dateInput('To', st.to, (v) => { st.to = v; upd(); }),
    slider({ label: 'Rolling window (days)', min: 5, max: 252, step: 1, value: st.w, onInput: (v) => { st.w = v; upd(); } }),
    slider({ label: 'EWMA decay λ', min: 0.8, max: 0.995, step: 0.005, value: st.lam, fmt: (v) => v.toFixed(3), onInput: (v) => { st.lam = v; upd(); } })),
  h('div', { class: 'row-flex', style: { marginTop: '10px' } }, S_('cc', 'Close-to-close (std dev)'), S_('ewma', 'EWMA (RiskMetrics)'), S_('garch', 'GARCH(1,1)'), S_('pk', 'Parkinson'), S_('gk', 'Garman–Klass'), S_('rs', 'Rogers–Satchell'), S_('yz', 'Yang–Zhang')),
  h('p', { class: 'desc', html: 'All numbers are <b>annualised</b> (daily × √252). Close-to-close is the plain standard deviation most assignments ask for. The range estimators use the day\'s high and low, so they need fewer days for the same accuracy. Yang–Zhang also handles overnight gaps. GARCH and EWMA react to shocks and fade back. GARCH is fitted by maximum likelihood on the chosen period.' }));
  const p1 = panel({ title: 'Annualised volatility', badge: 'live', span: 12 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const dl = h('div'); p1.actions.append(dl);
  const p2 = panel({ title: 'Roughness of volatility', sub: 'how jagged volatility is, H < 0.5 means rough', badge: 'ext', span: 6 });
  const c2 = chartBox(); p2.body.append(c2);
  const roughTxt = h('p', { class: 'desc' }); p2.body.append(roughTxt);
  const p3 = panel({ title: 'Return distribution', sub: 'daily returns vs a normal curve with the same volatility', badge: 'live', span: 6 });
  const c3 = chartBox(); p3.body.append(c3);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pPick.el, pOpt.el, p1.el, p2.el, p3.el),
    h('p', { class: 'desc' }, 'Theory: J.P. Morgan RiskMetrics (1996) for EWMA; Bollerslev (1986) GARCH; Parkinson (1980); Garman and Klass (1980); Rogers and Satchell (1991); Yang and Zhang (2000); Gatheral, Jaisson and Rosenbaum (2018) for rough volatility, with the noise correction from the Volatility research page. Implementation: Sumukha K Nayak. ' + SRC_NOTE)));
  let outCSV = null;
  const upd = debounce(async () => {
    if (!st.t) return;
    const s = await series(st.t);
    const idx = []; for (let i = 0; i < s.d.length; i++) if (s.d[i] >= st.from && s.d[i] <= st.to && s.a[i] != null) idx.push(i);
    if (idx.length < 60) { k.update([{ l: 'Choose a longer period', v: '–' }]); return; }
    const d = idx.map((i) => s.d[i]);
    const A = idx.map((i) => s.a[i]), O = idx.map((i) => s.ao[i]), Hh = idx.map((i) => s.ah[i]), L = idx.map((i) => s.al[i]);
    const r = A.map((a, i) => (i ? Math.log(a / A[i - 1]) : null));
    const ann = Math.sqrt(252);
    const ok = (i) => O[i] > 0 && Hh[i] > 0 && L[i] > 0 && Hh[i] >= L[i];
    const pkD = d.map((_, i) => (ok(i) ? Math.log(Hh[i] / L[i]) ** 2 / (4 * Math.log(2)) : null));
    const gkD = d.map((_, i) => (ok(i) ? 0.5 * Math.log(Hh[i] / L[i]) ** 2 - (2 * Math.log(2) - 1) * Math.log(A[i] / O[i]) ** 2 : null));
    const rsD = d.map((_, i) => (ok(i) ? Math.log(Hh[i] / A[i]) * Math.log(Hh[i] / O[i]) + Math.log(L[i] / A[i]) * Math.log(L[i] / O[i]) : null));
    const w = st.w;
    const series_ = {};
    const r1 = r.slice(1);
    series_.cc = [null, ...rollStd(r1, w)].map((v) => (v == null ? null : v * ann));
    series_.ewma = [null, ...ewma(r1, st.lam)].map((v) => v * ann);
    const g = garchFit(r1);
    series_.garch = [null, ...g.path].map((v) => v * ann);
    const sq = (x) => (x == null || x < 0 ? null : Math.sqrt(x) * ann);
    series_.pk = rollMean(pkD, w).map(sq); series_.gk = rollMean(gkD, w).map(sq); series_.rs = rollMean(rsD, w).map(sq);
    // Yang-Zhang
    const on = d.map((_, i) => (i && O[i] > 0 ? Math.log(O[i] / A[i - 1]) : null)), oc = d.map((_, i) => (O[i] > 0 ? Math.log(A[i] / O[i]) : null));
    const kk = 0.34 / (1.34 + (w + 1) / (w - 1));
    series_.yz = d.map((_, i) => {
      if (i < w) return null;
      const a = on.slice(i + 1 - w, i + 1).filter((v) => v != null), b = oc.slice(i + 1 - w, i + 1).filter((v) => v != null), c = rsD.slice(i + 1 - w, i + 1).filter((v) => v != null);
      if (a.length < w * 0.8 || b.length < w * 0.8 || c.length < w * 0.8) return null;
      return Math.sqrt(M.variance(a) + kk * M.variance(b) + (1 - kk) * M.mean(c)) * ann;
    });
    const NAMES = { cc: 'Close-to-close', ewma: 'EWMA', garch: 'GARCH(1,1)', pk: 'Parkinson', gk: 'Garman–Klass', rs: 'Rogers–Satchell', yz: 'Yang–Zhang' };
    const lastOf = (a) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null && isFinite(a[i])) return a[i]; return null; };
    const full = M.std(r1) * ann;
    const hasRange = pkD.filter((x) => x != null).length > idx.length * 0.5;
    k.update([
      { l: 'Volatility, whole period', v: pct(full, 1), tip: 'Std dev of daily log returns × √252' },
      { l: `Close-to-close, last ${w} days`, v: pct(lastOf(series_.cc), 1) },
      { l: 'EWMA today', v: pct(lastOf(series_.ewma), 1) },
      { l: 'GARCH next day', v: pct(g.next * ann, 1), d: `α ${g.a.toFixed(3)} · β ${g.b.toFixed(3)}`, tip: 'Forecast for the next trading day' },
      { l: 'GARCH half-life of a shock', v: isFinite(g.halfLife) ? `${g.halfLife.toFixed(0)} days` : '–', d: `persistence ${g.persist.toFixed(3)}` },
      { l: 'Yang–Zhang today', v: hasRange ? pct(lastOf(series_.yz), 1) : 'no high/low data' },
    ]);
    const c = colors(), col = { cc: c.text2, ewma: c.c[0], garch: c.accent, pk: c.c[2], gk: c.c[3], rs: c.c[4], yz: c.c[1] };
    draw(c1, Object.keys(NAMES).filter((m) => st.show[m]).map((m) => thin(d, series_[m].map((v) => (v == null ? null : v * 100)), NAMES[m], col[m])),
      { yaxis: { title: { text: 'Annualised volatility (%)' } }, hovermode: 'x unified' });
    outCSV = { cols: ['date', 'adj_close', 'log_return', ...Object.keys(NAMES).map((m) => `vol_${m}_annualised`)], rows: d.map((x, i) => [x, A[i], r[i] == null ? null : +r[i].toFixed(6), ...Object.keys(NAMES).map((m) => (series_[m][i] == null ? null : +series_[m][i].toFixed(6)))]) };
    dl.innerHTML = ''; dl.append(downloadBox(() => outCSV, () => `finzoid_volatility_${st.t}_${st.from}_${st.to}`));
    // roughness from daily Parkinson variance
    if (hasRange) {
      const lv = pkD.map((x) => (x > 0 ? 0.5 * Math.log(x) : null));
      const m = M.variogram(lv, 20);
      const hn = M.hNaive(m), hc = M.hCorrected(m);
      const lags = m.map((_, i) => i + 1);
      draw(c2, [dots(lags, m, 'Data', c.accent), thin(lags, lags.map((l) => hc.nu2 * l ** (2 * hc.H) + hc.c), 'Noise-corrected fit', c.c[0]), thin(lags, lags.map((l) => hn.nu2 * l ** (2 * hn.H)), 'Naive fit', c.muted, { line: { dash: 'dot', color: c.muted, width: 1.2 } })],
        { xaxis: { title: { text: 'Lag (days)' }, type: 'log' }, yaxis: { title: { text: 'Mean squared change in log vol' }, type: 'log' } });
      const gap = hc.H - hn.H;
      roughTxt.innerHTML = `Naive estimate <b>H = ${hn.H.toFixed(3)}</b>, noise-corrected <b>H = ${hc.H.toFixed(3)}</b>. ` + (gap > 0.02
        ? 'The correction raises H: part of the apparent roughness was measurement noise, because one day\'s high and low is only a noisy reading of that day\'s volatility. This is the main finding of the Volatility research.'
        : 'Here the fit finds no clear noise floor, so both estimates agree. A daily-range proxy cannot separate noise from roughness as well as intraday data can (the Volatility research uses 5-minute data), so treat this as indicative.') + ' Smooth, Brownian-like volatility would have H = 0.5.';
    } else { roughTxt.textContent = 'This series has no reliable high and low prices, so roughness cannot be estimated.'; }
    const hist = M.histogram(r1.map((x) => x * 100), 70);
    const sd = M.std(r1) * 100, mu = M.mean(r1) * 100, bw = hist.w;
    const xs = hist.x;
    draw(c3, [bars(xs, hist.y, 'Days', withAlpha(c.c[0], 0.75)), line(xs, xs.map((x) => (r1.length * bw * Math.exp(-0.5 * ((x - mu) / sd) ** 2)) / (sd * M.SQRT2PI)), 'Normal', c.accent)],
      { xaxis: { title: { text: 'Daily log return (%)' } }, yaxis: { title: { text: 'Days' } }, bargap: 0.05 });
  }, 150);
  upd();
}

// ------------------------------------------------------------------ 4. Futures and options
function impliedVol(price, S, K, T, r, call) {
  if (!(price > 0) || !(T > 0)) return null;
  const intrinsic = Math.max(0, call ? S - K * Math.exp(-r * T) : K * Math.exp(-r * T) - S);
  if (price <= intrinsic + 1e-6) return null;
  const f = (v) => (call ? bsCall(S, K, T, r, v) : bsPut(S, K, T, r, v)) - price;
  if (f(3) < 0) return null;
  const v = M.bisect(f, 0.005, 3, 1e-6);
  return isFinite(v) ? v : null;
}
async function fo(root) {
  const days = await P('fo/days');
  const c = colors();
  const st = { sym: 'NIFTY', day: days.opt[days.opt.length - 1], osym: 'NIFTY', exp: null, r: 0.06, idx: 'NIFTY' };
  // ---- futures
  const pF = panel({ title: 'Futures history', sub: `${days.fut[0]} to ${days.fut[1]}, near / next / far month`, badge: 'live', span: 12 });
  const fSel = select({ label: 'Underlying', options: days.symbols, value: st.sym, onChange: (v) => { st.sym = v; updF(); } });
  const kF = kpis([]);
  const cF1 = chartBox(), cF2 = chartBox(), cF3 = chartBox();
  const dlF = h('div'); pF.actions.append(dlF);
  pF.body.append(h('div', { class: 'controls row' }, fSel), kF, h('div', { class: 'grid' }, h('div', { class: 's4' }, cF1), h('div', { class: 's4' }, cF2), h('div', { class: 's4' }, cF3)),
    h('p', { class: 'desc', html: '<b>Basis</b> = futures price − spot. <b>Implied carry</b> = (F/S)<sup>365/days</sup> − 1, the yearly rate the futures price builds in. It is roughly the interest rate minus the dividend yield. Open interest is the number of contracts still open. The rollover share is the next month\'s open interest as a share of near plus next. It rises in expiry week as traders roll.' }));
  // ---- option chain
  const pO = panel({ title: 'Option chain', sub: 'any F&O underlying, last ' + days.opt.length + ' trading days', badge: 'live', span: 12 });
  const dSel = select({ label: 'Trading day', options: days.opt.slice().reverse(), value: st.day, onChange: (v) => { st.day = v; updO(); } });
  const oSel = select({ label: 'Underlying', options: days.symbols, value: st.osym, onChange: (v) => { st.osym = v; st.exp = null; updO(); } });
  const eSel = select({ label: 'Expiry', options: [], value: '', onChange: (v) => { st.exp = v; updO(); } });
  const rSl = slider({ label: 'Interest rate for implied vol', min: 0, max: 0.1, step: 0.0025, value: st.r, fmt: (v) => pct(v, 2), onInput: (v) => { st.r = v; updO(); } });
  const kO = kpis([]);
  const cO1 = chartBox(), cO2 = chartBox();
  const tO = h('div');
  const dlO = h('div'); pO.actions.append(dlO);
  pO.body.append(h('div', { class: 'controls row' }, dSel, oSel, eSel, rSl), kO, h('div', { class: 'grid' }, h('div', { class: 's6' }, cO1), h('div', { class: 's6' }, cO2)), tO,
    h('p', { class: 'desc', html: 'Prices are NSE closing prices. Implied volatility is backed out with Black (1976) on the forward price implied by put-call parity, so dividends and futures trading below spot are handled. Only strikes that traded that day get one. Strikes with no trades are left blank, because their price may be stale. <b>Max pain</b> is the strike where option buyers as a group would get the least at expiry. <b>PCR</b> is put open interest ÷ call open interest.' }));
  // ---- index stats
  const pI = panel({ title: 'Index option indicators', sub: 'daily, from the full NSE option file', badge: 'live', span: 12 });
  const iSel = seg({ options: [['NIFTY', 'NIFTY'], ['BANKNIFTY', 'BANK NIFTY']], value: st.idx, onChange: (v) => { st.idx = v; updI(); } });
  const cI1 = chartBox(), cI2 = chartBox(), cI3 = chartBox();
  const dlI = h('div'); pI.actions.append(dlI);
  pI.body.append(iSel, h('div', { class: 'grid' }, h('div', { class: 's4' }, cI1), h('div', { class: 's4' }, cI2), h('div', { class: 's4' }, cI3)),
    h('p', { class: 'desc' }, 'ATM implied volatility uses the expiry closest to 30 days and the strike nearest to spot (average of call and put), at a 6.5% rate. PCR above 1 means more puts than calls are open. Traders read that both as fear and as support from put writers, so use it alongside price.'));
  root.append(h('div', { class: 'stack' }, h('div', { class: 'grid' }, pF.el, pO.el, pI.el),
    h('p', { class: 'desc' }, 'Data: NSE F&O bhavcopy (UDiFF format), cleaned into one row per contract per day. Option pricing: Black and Scholes (1973), Merton (1973). Implementation: Sumukha K Nayak. ' + SRC_NOTE)));

  let futRows = [];
  const updF = async () => {
    const rows = await P('fo/fut/' + st.sym);
    // row: date, spot, [exp, close, settle, oi, vol] x3, lot
    futRows = rows;
    const d = rows.map((r) => r[0]), S = rows.map((r) => r[1]), F1 = rows.map((r) => r[3]), F2 = rows.map((r) => r[8]);
    const days_ = rows.map((r) => (r[2] ? Math.max(1, (new Date(r[2]) - new Date(r[0])) / 864e5) : null));
    // implied carry from the near contract, or the next one when the near expires within 10 days (too noisy)
    const carry = rows.map((r, i) => {
      const useNext = days_[i] < 10 && r[8] && r[7];
      const F = useNext ? r[8] : r[3], dd = useNext ? Math.max(1, (new Date(r[7]) - new Date(r[0])) / 864e5) : days_[i];
      return F && r[1] && dd ? ((F / r[1]) ** (365 / dd) - 1) * 100 : null;
    });
    const roll = rows.map((r) => (r[5] + (r[10] || 0) > 0 ? (100 * (r[10] || 0)) / (r[5] + (r[10] || 0)) : null));
    const L = rows[rows.length - 1];
    kF.update([
      { l: 'Spot', v: fmt(L[1], 2) }, { l: 'Near future', v: fmt(L[3], 2), d: 'expiry ' + L[2] },
      { l: 'Basis', v: fmt(L[3] - L[1], 2), d: spct(L[3] / L[1] - 1, 2) },
      { l: 'Implied carry (a year)', v: carry[carry.length - 1] == null ? '–' : fmt(carry[carry.length - 1], 2) + '%', d: days_[days_.length - 1] < 10 ? 'from next month (near expires soon)' : 'from near month' },
      { l: 'Open interest (all months)', v: int(L[5] + (L[10] || 0) + (L[15] || 0)) }, { l: 'Lot size', v: int(L[17]) },
    ]);
    draw(cF1, [thin(d, S, 'Spot', c.text2), thin(d, F1, 'Near month', c.accent), thin(d, F2, 'Next month', c.c[0])], { yaxis: { title: { text: 'Price' } }, hovermode: 'x unified' });
    draw(cF2, [thin(d, carry, 'Implied carry (% a year)', c.accent), thin(d, roll, 'Rollover (% of OI in next month)', c.c[0])],
      { yaxis: { title: { text: '%' } }, hovermode: 'x unified' });
    draw(cF3, [bars(d, rows.map((r) => r[5] + (r[10] || 0) + (r[15] || 0)), 'Open interest, all months', withAlpha(c.c[0], 0.7))],
      { yaxis: { title: { text: 'Contracts' } }, showlegend: false, bargap: 0.1 });
    dlF.innerHTML = ''; dlF.append(downloadBox(() => ({ cols: ['date', 'spot', 'near_expiry', 'near_close', 'near_settle', 'near_oi', 'near_volume', 'next_expiry', 'next_close', 'next_settle', 'next_oi', 'next_volume', 'far_expiry', 'far_close', 'far_settle', 'far_oi', 'far_volume', 'lot_size'], rows: futRows }), () => `finzoid_futures_${st.sym}`));
  };
  let chainOut = null;
  const updO = async () => {
    const day = await P('fo/opt/' + st.day.replace(/-/g, ''));
    const u = day[st.osym];
    if (!u) { kO.update([{ l: 'No options for this underlying on this day', v: '–' }]); tO.innerHTML = ''; return; }
    const exps = Object.keys(u.x).sort();
    if (!st.exp || !u.x[st.exp]) st.exp = exps[0];
    eSel.fill(exps, st.exp);
    const S = u.S, T = Math.max((new Date(st.exp) - new Date(st.day)) / 864e5, 0.5) / 365;
    const byK = new Map();
    for (const [K, isC, cls, stl, oi, doi, v] of u.x[st.exp]) {
      if (!byK.has(K)) byK.set(K, { K });
      const row = byK.get(K), p = isC ? 'c' : 'p';
      Object.assign(row, { [p + 'px']: cls, [p + 'stl']: stl, [p + 'oi']: oi, [p + 'doi']: doi, [p + 'v']: v });
    }
    const rows = [...byK.values()].sort((a, b) => a.K - b.K);
    // Forward price from put-call parity, F = K + e^{rT}(C - P), median over the 3 traded strikes nearest spot.
    // Pricing off the forward (Black 1976) keeps call and put implied vols consistent even when futures trade below spot.
    const pair = rows.filter((r) => r.cv > 0 && r.pv > 0).sort((a, b) => Math.abs(a.K - S) - Math.abs(b.K - S)).slice(0, 3);
    const Fs = pair.map((r) => r.K + Math.exp(st.r * T) * (r.cpx - r.ppx)).sort((a, b) => a - b);
    const F = Fs.length ? Fs[Math.floor(Fs.length / 2)] : S * Math.exp(st.r * T);
    const Sx = F * Math.exp(-st.r * T); // spot-equivalent of the forward
    rows.forEach((r) => {
      r.civ = r.cv > 0 ? impliedVol(r.cpx, Sx, r.K, T, st.r, true) : null;
      r.piv = r.pv > 0 ? impliedVol(r.ppx, Sx, r.K, T, st.r, false) : null;
    });
    const ks = rows.map((r) => r.K);
    const pain = ks.map((k) => rows.reduce((s, r) => s + Math.max(0, k - r.K) * (r.coi || 0) + Math.max(0, r.K - k) * (r.poi || 0), 0));
    const maxPain = ks[pain.indexOf(Math.min(...pain))];
    const coi = rows.reduce((s, r) => s + (r.coi || 0), 0), poi = rows.reduce((s, r) => s + (r.poi || 0), 0);
    const atm = rows.reduce((b, r) => (Math.abs(r.K - S) < Math.abs(b.K - S) ? r : b), rows[0]);
    const atmIv = [atm.civ, atm.piv].filter((x) => x != null);
    kO.update([
      { l: 'Spot', v: fmt(S, 2) }, { l: 'Forward (from parity)', v: fmt(F, 2), d: spct(F / S - 1, 2) + ' vs spot', tip: 'F = K + e^(rT)(C − P) at the traded strikes nearest spot' }, { l: 'Days to expiry', v: (T * 365).toFixed(0) }, { l: 'ATM strike', v: fmt(atm.K, 0) },
      { l: 'ATM implied vol', v: atmIv.length ? pct(M.mean(atmIv), 1) : '–' }, { l: 'PCR (open interest)', v: coi ? fmt(poi / coi, 2) : '–' },
      { l: 'Max pain', v: fmt(maxPain, 0) }, { l: 'Lot size', v: int(u.lot) },
    ]);
    // keep the window around spot readable
    const near = rows.filter((r) => Math.abs(r.K / S - 1) < 0.15);
    draw(cO1, [bars(near.map((r) => r.K), near.map((r) => r.coi || 0), 'Call OI', withAlpha(c.neg, 0.75)), bars(near.map((r) => r.K), near.map((r) => r.poi || 0), 'Put OI', withAlpha(c.pos, 0.75))],
      { barmode: 'group', xaxis: { title: { text: 'Strike' } }, yaxis: { title: { text: 'Open interest' } }, shapes: [{ type: 'line', x0: S, x1: S, yref: 'paper', y0: 0, y1: 1, line: { color: c.accent, dash: 'dot' } }], bargap: 0.15 });
    draw(cO2, [dots(near.filter((r) => r.civ).map((r) => r.K), near.filter((r) => r.civ).map((r) => r.civ * 100), 'Call IV', c.neg, { mode: 'lines+markers', marker: { size: 6, color: c.neg } }),
      dots(near.filter((r) => r.piv).map((r) => r.K), near.filter((r) => r.piv).map((r) => r.piv * 100), 'Put IV', c.pos, { mode: 'lines+markers', marker: { size: 6, color: c.pos } })],
      { xaxis: { title: { text: 'Strike' } }, yaxis: { title: { text: 'Implied volatility (%)' } }, shapes: [{ type: 'line', x0: S, x1: S, yref: 'paper', y0: 0, y1: 1, line: { color: c.accent, dash: 'dot' } }] });
    const P2 = (v) => (v == null ? '' : fmt(v, 2)), IV = (v) => (v == null ? '' : pct(v, 1)), I = (v) => (v == null ? '' : int(v));
    tO.innerHTML = '';
    tO.append(table({ columns: [
      { key: 'coi', label: 'Call OI', num: true, fmt: I }, { key: 'cdoi', label: 'Chg OI', num: true, fmt: I }, { key: 'cv', label: 'Volume', num: true, fmt: I },
      { key: 'civ', label: 'IV', num: true, fmt: IV }, { key: 'cpx', label: 'Call price', num: true, fmt: P2 },
      { key: 'K', label: 'Strike', num: true, fmt: (v) => fmt(v, v % 1 ? 1 : 0), cls: 'strike' },
      { key: 'ppx', label: 'Put price', num: true, fmt: P2 }, { key: 'piv', label: 'IV', num: true, fmt: IV },
      { key: 'pv', label: 'Volume', num: true, fmt: I }, { key: 'pdoi', label: 'Chg OI', num: true, fmt: I }, { key: 'poi', label: 'Put OI', num: true, fmt: I },
    ], rows: near, maxHeight: 420, rowClass: (r) => (r.K === atm.K ? 'hl' : '') }));
    requestAnimationFrame(() => { const w = tO.querySelector('.tbl-wrap'), tr = tO.querySelector('tr.hl'); if (w && tr) w.scrollTop = tr.offsetTop - w.clientHeight / 2; });
    chainOut = { cols: ['date', 'underlying', 'expiry', 'spot', 'forward_parity', 'strike', 'call_close', 'call_settle', 'call_oi', 'call_chg_oi', 'call_volume', 'call_iv', 'put_close', 'put_settle', 'put_oi', 'put_chg_oi', 'put_volume', 'put_iv'],
      rows: rows.map((r) => [st.day, st.osym, st.exp, S, +F.toFixed(2), r.K, r.cpx, r.cstl, r.coi, r.cdoi, r.cv, r.civ == null ? null : +r.civ.toFixed(4), r.ppx, r.pstl, r.poi, r.pdoi, r.pv, r.piv == null ? null : +r.piv.toFixed(4)]) };
    dlO.innerHTML = ''; dlO.append(downloadBox(() => chainOut, () => `finzoid_optionchain_${st.osym}_${st.exp}_${st.day}`));
  };
  let idxOut = null;
  const updI = async () => {
    const all = await P('fo/idx_stats');
    const rows = all.filter((r) => r[1] === st.idx);
    const d = rows.map((r) => r[0]);
    draw(cI1, [thin(d, rows.map((r) => r[5]), 'ATM implied vol (%)', c.accent)], { yaxis: { title: { text: 'ATM implied vol (%)' } }, showlegend: false, hovermode: 'x unified' });
    draw(cI3, [thin(d, rows.map((r) => r[3]), 'PCR', c.c[0])], { yaxis: { title: { text: 'Put-call ratio (OI)' } }, showlegend: false, hovermode: 'x unified', shapes: [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 1, y1: 1, line: { color: c.muted, dash: 'dot', width: 1 } }] });
    draw(cI2, [thin(d, rows.map((r) => r[2]), 'Spot', c.text2), thin(d, rows.map((r) => r[4]), 'Max pain (near expiry)', c.accent, { line: { shape: 'hv', color: c.accent, width: 1.2 } })],
      { yaxis: { title: { text: 'Index level' } }, hovermode: 'x unified' });
    idxOut = { cols: ['date', 'index', 'spot', 'pcr_oi', 'max_pain_near_expiry', 'atm_iv_pct', 'iv_expiry_used', 'call_oi_total', 'put_oi_total', 'near_expiry'], rows };
    dlI.innerHTML = ''; dlI.append(downloadBox(() => idxOut, () => `finzoid_${st.idx}_option_indicators`));
  };
  await Promise.all([updF(), updO(), updI()]);
}

// ------------------------------------------------------------------ 5. Full market (latest cash-market bhavcopy)
async function market(root) {
  const cm = await P('cm_latest');
  // A stock that opens at less than half or more than double its previous close has almost surely had a split,
  // bonus or similar action: NSE's previous close is then on the old basis, so the % change is not real.
  const rows = cm.rows.map(([t, s, isin, o, hi, lo, c, pc, v, val]) => {
    const ca = pc && o && (o / pc < 0.5 || o / pc > 2);
    return { t, s, isin, o, hi, lo, c, pc, v, val, ca, ch: pc && !ca ? c / pc - 1 : null };
  });
  const caList = rows.filter((r) => r.ca && r.s === 'EQ').map((r) => r.t);
  const eq = rows.filter((r) => r.s === 'EQ');
  const adv = eq.filter((r) => r.ch > 0).length, dec = eq.filter((r) => r.ch < 0).length;
  const k = kpis([
    { l: 'Trading day', v: cm.date }, { l: 'Securities', v: int(rows.length) },
    { l: 'Advances / declines (EQ)', v: `${adv} / ${dec}`, tone: adv >= dec ? 'pos' : 'neg' },
    { l: 'Turnover (EQ)', v: 'Rs ' + int(eq.reduce((s, r) => s + (r.val || 0), 0)) + ' cr' },
    { l: 'Likely corporate actions', v: String(caList.length), d: caList.slice(0, 4).join(', ') + (caList.length > 4 ? '…' : ''), tip: 'Opened below half or above double the previous close (split, bonus); change left blank' },
  ]);
  const st = { q: '', series: 'EQ', minVal: 1 };
  const pT = panel({ title: 'Every listed security', sub: 'NSE cash market, ' + cm.date, badge: 'live', span: 12, flush: true });
  const q = h('input', { type: 'search', placeholder: 'Filter by symbol…', 'aria-label': 'Filter' });
  const tb = h('div');
  pT.actions.append(downloadBox(() => ({ cols: ['symbol', 'series', 'isin', 'open', 'high', 'low', 'close', 'prev_close', 'change_pct', 'volume', 'turnover_cr', 'likely_corporate_action'], rows: rows.map((r) => [r.t, r.s, r.isin, r.o, r.hi, r.lo, r.c, r.pc, r.ch == null ? null : +(r.ch * 100).toFixed(3), r.v, r.val, r.ca ? 'yes' : '']) }), () => `finzoid_nse_cash_${cm.date}`));
  const ctl = h('div', { class: 'controls row', style: { padding: '12px 14px 0' } }, h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Symbol')), q),
    select({ label: 'Series', options: [['EQ', 'EQ (regular)'], ['all', 'All series'], ['BE', 'BE (trade-to-trade)'], ['SM', 'SME']], value: st.series, onChange: (v) => { st.series = v; upd(); } }),
    select({ label: 'Minimum turnover', options: [[0, 'Any'], [1, 'Rs 1 cr'], [10, 'Rs 10 cr'], [100, 'Rs 100 cr']], value: st.minVal, onChange: (v) => { st.minVal = +v; upd(); } }));
  pT.body.append(ctl, tb);
  const pG = panel({ title: 'Top gainers', sub: 'EQ, turnover above Rs 10 cr', badge: 'live', span: 6, flush: true });
  const pL = panel({ title: 'Top losers', sub: 'EQ, turnover above Rs 10 cr', badge: 'live', span: 6, flush: true });
  const liquid = eq.filter((r) => r.val >= 10 && r.ch != null && !r.ca);
  const small = [{ key: 't', label: 'Symbol' }, { key: 'c', label: 'Close', num: true, fmt: (v) => fmt(v, 2) }, { key: 'ch', label: 'Change', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'val', label: 'Turnover (Rs cr)', num: true, fmt: (v) => fmt(v, 1) }];
  pG.body.append(table({ columns: small, rows: liquid.slice().sort((a, b) => b.ch - a.ch).slice(0, 15), maxHeight: 0 }));
  pL.body.append(table({ columns: small, rows: liquid.slice().sort((a, b) => a.ch - b.ch).slice(0, 15), maxHeight: 0 }));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pT.el, pG.el, pL.el), h('p', { class: 'desc' }, 'From the NSE cash-market bhavcopy for the latest trading day in this build. ' + SRC_NOTE)));
  const cols = [{ key: 't', label: 'Symbol' }, { key: 's', label: 'Series' }, { key: 'o', label: 'Open', num: true, fmt: (v) => fmt(v, 2) }, { key: 'hi', label: 'High', num: true, fmt: (v) => fmt(v, 2) }, { key: 'lo', label: 'Low', num: true, fmt: (v) => fmt(v, 2) }, { key: 'c', label: 'Close', num: true, fmt: (v) => fmt(v, 2) }, { key: 'ch', label: 'Change', num: true, fmt: (v, r) => (r.ca ? 'split/bonus?' : spct(v, 2)), cls: (v, r) => (r.ca ? 'faint' : v >= 0 ? 'pos' : 'neg') }, { key: 'v', label: 'Volume', num: true, fmt: int }, { key: 'val', label: 'Turnover (Rs cr)', num: true, fmt: (v) => fmt(v, 2) }];
  const tbl = table({ columns: cols, rows: [], maxHeight: 520, initialSort: ['val', -1] });
  tb.append(tbl);
  const upd = () => {
    const s = q.value.trim().toUpperCase();
    tbl.update(rows.filter((r) => (st.series === 'all' || r.s === st.series) && (r.val || 0) >= st.minVal && (!s || r.t.includes(s))).slice(0, 3000));
  };
  q.addEventListener('input', debounce(upd, 100));
  upd();
}

// ------------------------------------------------------------------ 6. Formulas and sources
async function guide(root) {
  const uni = await P('universe');
  const pF = panel({ title: 'Formulas used', span: 7 });
  pF.body.append(read(
    '<b>Simple return</b> r<sub>t</sub> = P<sub>t</sub> / P<sub>t−1</sub> − 1. <b>Log return</b> ln(P<sub>t</sub> / P<sub>t−1</sub>). Log returns add up over time, simple returns add up across a portfolio. P is the adjusted close.',
    '<b>Annualised arithmetic mean</b> = mean(r) × N, with N = 252 (daily), 52 (weekly) or 12 (monthly). <b>CAGR</b> = (P<sub>end</sub> / P<sub>start</sub>)<sup>1/years</sup> − 1. Arithmetic mean ≈ CAGR + σ²/2.',
    '<b>Annualised volatility</b> = std dev(r) × √N, sample standard deviation (divide by n − 1).',
    '<b>EWMA</b> σ²<sub>t</sub> = λσ²<sub>t−1</sub> + (1 − λ)r²<sub>t−1</sub>, λ = 0.94 as in RiskMetrics. <b>GARCH(1,1)</b> σ²<sub>t</sub> = ω + αε²<sub>t−1</sub> + βσ²<sub>t−1</sub>, fitted by maximum likelihood with ω set so the long-run variance equals the sample variance.',
    '<b>Parkinson</b> σ² = (ln H/L)² / (4 ln 2). <b>Garman–Klass</b> σ² = ½(ln H/L)² − (2 ln 2 − 1)(ln C/O)². <b>Rogers–Satchell</b> σ² = ln(H/C)ln(H/O) + ln(L/C)ln(L/O). <b>Yang–Zhang</b> σ² = σ²<sub>overnight</sub> + kσ²<sub>open-to-close</sub> + (1 − k)σ²<sub>RS</sub>, k = 0.34 / (1.34 + (n+1)/(n−1)).',
    '<b>Sharpe</b> = (annual mean − r<sub>f</sub>) / annual volatility. <b>Sortino</b> uses only returns below r<sub>f</sub> in the denominator. <b>Beta</b> = cov(r, r<sub>NIFTY</sub>) / var(r<sub>NIFTY</sub>). <b>Max drawdown</b> = largest fall from a previous peak.',
    '<b>Implied volatility</b>: the σ that makes the Black–Scholes price equal the market price, found by bisection. <b>Implied carry</b> = (F/S)<sup>365/days</sup> − 1.',
    '<b>Roughness H</b>: slope of log E[(log σ<sub>t+Δ</sub> − log σ<sub>t</sub>)²] against log Δ, halved. Brownian-like volatility has H = 0.5. Rough volatility has H near 0.1.'));
  const pS = panel({ title: 'Data sources and cleaning', span: 5 });
  pS.body.append(read(
    `<b>Prices</b>: Yahoo Finance daily OHLC, close, adjusted close and volume for ${uni.series.length} series (indices, NIFTY 100 stocks, gold ETF, USD/INR), from 2015. Built on ${uni.built}.`,
    '<b>Constituents</b>: NSE NIFTY 100 list. <b>Futures and options</b>: NSE F&O bhavcopy, one file per trading day, rows with no open interest and no trades dropped. <b>Full market</b>: NSE cash-market bhavcopy.',
    '<b>Cleaning</b>: any price more than 40% away from its 21-day centred median is treated as a bad print and left blank (not filled). Non-positive prices are removed. Nothing is interpolated: a blank means no reliable data.',
    '<b>Adjusted prices</b> are scaled for splits, bonuses and dividends, so use them for returns. Use unadjusted close to match a price printed on a given day.',
    '<b>How to cite</b>: "Data: NSE and Yahoo Finance, cleaned by FinZoid (Sumukha K Nayak), accessed on [date]."',
    '<b>Use</b>: for study, assignments and research. The underlying data belongs to NSE and Yahoo. Check their terms before any commercial use.'));
  const pU = panel({ title: 'Series available', badge: 'live', span: 12, flush: true });
  pU.body.append(table({ columns: [{ key: 't', label: 'Ticker' }, { key: 'n', label: 'Name' }, { key: 'g', label: 'Group' }, { key: 's', label: 'Sector' }, { key: 'from', label: 'From' }, { key: 'to', label: 'To' }, { key: 'miss', label: 'Blank days', num: true }], rows: uni.series, maxHeight: 420 }));
  root.append(h('div', { class: 'grid' }, pF.el, pS.el, pU.el));
}
