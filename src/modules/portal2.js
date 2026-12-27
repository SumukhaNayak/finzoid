// Data Portal, second part: mutual funds, CAPM and market-model regressions, and loading the data from code.
import { h, panel, chartBox, kpis, select, seg, button, table, read, downloadCSV } from '../lib/ui.js';
import { draw, colors, line, dots } from '../lib/chart.js';
import { load } from '../lib/data.js';
import * as M from '../lib/math.js';
import { pct, spct, fmt } from '../lib/format.js';

const f = (v, d = 2) => (v == null || !isFinite(v) ? '–' : Number(v).toFixed(d));

// ------------------------------------------------------------------ mutual funds
function fundStats(d, nav, years) {
  const end = new Date(d[d.length - 1]);
  const from = new Date(end); from.setFullYear(end.getFullYear() - years);
  const i0 = d.findIndex((x) => new Date(x) >= from);
  if (i0 < 0 || new Date(d[0]) > from) return null;
  const n = nav.slice(i0), ds = d.slice(i0);
  const yrs = (new Date(ds[ds.length - 1]) - new Date(ds[0])) / 3.15576e10;
  const r = []; for (let i = 1; i < n.length; i++) r.push(Math.log(n[i] / n[i - 1]));
  const vol = M.std(r) * Math.sqrt(252);
  let pk = -Infinity, mdd = 0; for (const x of n) { pk = Math.max(pk, x); mdd = Math.min(mdd, x / pk - 1); }
  const cagr = (n[n.length - 1] / n[0]) ** (1 / yrs) - 1;
  const down = r.filter((x) => x < 0);
  const dvol = Math.sqrt(down.reduce((s, x) => s + x * x, 0) / r.length) * Math.sqrt(252);
  return { cagr, vol, mdd, sharpe: (cagr - 0.065) / vol, sortino: (cagr - 0.065) / dvol };
}
function rolling(d, nav, years) {
  // rolling CAGR over every window of `years`, sampled monthly
  const out = [];
  let j = 0;
  for (let i = 0; i < d.length; i += 21) {
    const t = new Date(d[i]); const s = new Date(t); s.setFullYear(t.getFullYear() - years);
    while (j < i && new Date(d[j]) < s) j++;
    if (new Date(d[0]) > s) continue;
    out.push([d[i], (nav[i] / nav[j]) ** (1 / years) - 1]);
  }
  return out;
}

export async function mf(root, params = {}) {
  const ix = await load('insights/mf/index');
  const c = colors();
  const F = ix.funds;
  const cats = [...new Set(F.map((x) => x.cat))];
  const want = +params.f && F.some((x) => x.code === +params.f) ? +params.f : null; // a fund chosen from search
  const st = { pick: want ? [want] : [F.find((x) => /parag parikh flexi/i.test(x.name))?.code, F.find((x) => /nifty 50 index/i.test(x.name))?.code, F.find((x) => x.cat === 'Small cap')?.code].filter(Boolean), yrs: 3, roll: 3 };
  const box = h('div', { class: 'mf-pick' });
  const paintPick = () => {
    box.innerHTML = '';
    for (const cat of cats) {
      box.append(h('div', { class: 'pick-g' }, cat), ...F.filter((x) => x.cat === cat).map((x) => {
        const cb = h('input', { type: 'checkbox', checked: st.pick.includes(x.code) || null });
        cb.addEventListener('change', () => { st.pick = cb.checked ? [...st.pick, x.code].slice(-8) : st.pick.filter((y) => y !== x.code); paintPick(); upd(); });
        return h('label', { class: 'pick-i' }, cb, h('span', {}, x.name.replace(/ - Direct Plan.*| Direct Plan.*|- Direct.*/i, '')));
      }));
    }
  };
  paintPick();
  const pP = panel({ title: 'Choose up to 8 funds', sub: `${F.length} direct growth plans`, badge: 'live', span: 4 });
  pP.body.append(box);
  const k = kpis([]);
  const pC = panel({ title: 'Growth of Rs 10,000', span: 8 });
  const ctl = h('div', { class: 'controls row' },
    seg({ label: 'Period for statistics', options: [[1, '1 year'], [3, '3 years'], [5, '5 years'], [10, '10 years']], value: st.yrs, onChange: (v) => { st.yrs = +v; upd(); } }),
    seg({ label: 'Rolling return window', options: [[1, '1 year'], [3, '3 years'], [5, '5 years']], value: st.roll, onChange: (v) => { st.roll = +v; upd(); } }));
  const c1 = chartBox('tall'); pC.body.append(ctl, c1);
  const pR = panel({ title: 'Rolling returns', sub: 'Annualised return of every window ending on each date: shows how much the result depends on when you invested', span: 12 });
  const c2 = chartBox(); pR.body.append(c2);
  const pT = panel({ title: 'Risk and return', span: 12, flush: true });
  const note = read('NAV history from AMFI through the free mfapi.in service, updated every evening. Returns use NAV only, so they are after the fund\'s expense ratio but before exit load and tax. Sharpe and Sortino use a 6.5% risk-free rate. Past returns do not predict future returns; the rolling chart shows how wide the range of outcomes was.');
  root.append(h('div', { class: 'grid' }, pP.el, pC.el, h('div', { class: 's12' }, k), pR.el, pT.el, h('div', { class: 's12' }, note)));
  const cache = new Map();
  const get = (code) => { if (!cache.has(code)) cache.set(code, load('insights/mf/' + code)); return cache.get(code); };
  async function upd() {
    const funds = await Promise.all(st.pick.map(get));
    if (!funds.length) { k.update([]); return; }
    const short = (x) => x.name.replace(/ - Direct Plan.*| Direct Plan.*|- Direct.*/i, '');
    const start = funds.map((x) => x.d[0]).sort().pop();
    const pal = c.c;
    draw(c1, funds.map((x, i) => { const i0 = x.d.findIndex((d) => d >= start); return line(x.d.slice(i0), x.nav.slice(i0).map((v) => 10000 * v / x.nav[i0]), short(x), pal[i % 8]); }),
      { yaxis: { title: { text: 'Rs' }, type: 'log' }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.18 } });
    draw(c2, funds.map((x, i) => { const r = rolling(x.d, x.nav, st.roll); return line(r.map((p) => p[0]), r.map((p) => p[1] * 100), short(x), pal[i % 8]); }),
      { yaxis: { title: { text: `${st.roll}-year return, annualised (%)` } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
    const rows = funds.map((x) => {
      const s = fundStats(x.d, x.nav, st.yrs) || {};
      const rr = rolling(x.d, x.nav, st.roll).map((p) => p[1]);
      return { name: short(x), house: x.house, from: x.d[0], nav: x.nav[x.nav.length - 1], ...s, rmin: rr.length ? Math.min(...rr) : null, rmed: rr.length ? M.quantile(rr, 0.5) : null, pneg: rr.length ? rr.filter((v) => v < 0).length / rr.length : null };
    });
    const best = rows.filter((r) => r.sharpe != null).sort((a, b) => b.sharpe - a.sharpe)[0];
    k.update([
      { l: 'Funds compared', v: String(rows.length), d: `NAV to ${ix.built}` },
      best ? { l: `Best Sharpe, ${st.yrs} years`, v: f(best.sharpe), d: best.name } : { l: 'Best Sharpe', v: '–' },
      { l: `Widest ${st.roll}-year range`, v: (() => { const w = rows.filter((r) => r.rmin != null).sort((a, b) => a.rmin - b.rmin)[0]; return w ? pct(w.rmin) : '–'; })(), d: 'worst rolling return' },
    ]);
    pT.body.innerHTML = '';
    pT.body.append(table({
      columns: [{ key: 'name', label: 'Fund' }, { key: 'cagr', label: `CAGR ${st.yrs}y`, num: true, fmt: (v) => pct(v) }, { key: 'vol', label: 'Volatility', num: true, fmt: (v) => pct(v) },
        { key: 'mdd', label: 'Max fall', num: true, fmt: (v) => pct(v), cls: () => 'neg' }, { key: 'sharpe', label: 'Sharpe', num: true, fmt: (v) => f(v) }, { key: 'sortino', label: 'Sortino', num: true, fmt: (v) => f(v) },
        { key: 'rmed', label: `Median ${st.roll}y rolling`, num: true, fmt: (v) => pct(v) }, { key: 'rmin', label: `Worst ${st.roll}y rolling`, num: true, fmt: (v) => pct(v) },
        { key: 'pneg', label: 'Windows with a loss', num: true, fmt: (v) => pct(v, 0) }],
      rows, maxHeight: 0 }),
    h('div', { style: { padding: '8px 12px' } }, button('CSV of NAVs', async () => {
      const fs = await Promise.all(st.pick.map(get));
      const dates = [...new Set(fs.flatMap((x) => x.d))].sort();
      const maps = fs.map((x) => new Map(x.d.map((d, i) => [d, x.nav[i]])));
      downloadCSV('finzoid_mutual_fund_nav.csv', dates.map((d) => [d, ...maps.map((m) => m.get(d) ?? '')]), ['date', ...fs.map(short)]);
    }, 'sm')));
  }
  upd();
}

// ------------------------------------------------------------------ CAPM and market model
export async function capm(root, params = {}) {
  const [uni, cal] = await Promise.all([load('portal/universe'), load('portal/cal')]);
  const c = colors();
  const U = uni.series.filter((u) => u.g !== 'Index' || u.t !== 'NIFTY50');
  const st = { t: params.t && U.some((u) => u.t === params.t) ? params.t : 'HDFCBANK', m: 'NIFTY50', freq: 'W', yrs: 3, rf: 0.065 };
  const opts = U.map((u) => [u.t, `${u.t} · ${u.n}`]);
  const k = kpis([]);
  const ctl = h('div', { class: 'controls row' },
    select({ label: 'Stock or index', options: opts, value: st.t, onChange: (v) => { st.t = v; upd(); } }),
    select({ label: 'Market', options: [['NIFTY50', 'NIFTY 50'], ['NIFTY500', 'NIFTY 500'], ['NIFTYNEXT50', 'NIFTY Next 50']].filter(([t]) => uni.series.some((u) => u.t === t)), value: st.m, onChange: (v) => { st.m = v; upd(); } }),
    seg({ label: 'Returns', options: [['D', 'Daily'], ['W', 'Weekly'], ['M', 'Monthly']], value: st.freq, onChange: (v) => { st.freq = v; upd(); } }),
    seg({ label: 'Window', options: [[1, '1 year'], [3, '3 years'], [5, '5 years']], value: st.yrs, onChange: (v) => { st.yrs = +v; upd(); } }));
  const pC = panel({ title: 'Excess return of the stock against the market', badge: 'live', span: 7 });
  const c1 = chartBox('tall'); pC.body.append(c1);
  const pR = panel({ title: 'Regression output', span: 5 });
  const pB = panel({ title: 'Rolling beta', sub: 'Window of the same length, moved one period at a time', span: 12 });
  const c2 = chartBox(); pB.body.append(c2);
  const note = read('The market model regresses the stock\'s excess return on the market\'s excess return: r<sub>i</sub> − r<sub>f</sub> = α + β (r<sub>m</sub> − r<sub>f</sub>) + ε. β measures market risk, α the average return not explained by the market, and R² the share of the stock\'s variance that comes from the market. Standard errors are ordinary least squares; the t-stat of α tests whether it differs from zero. Prices are adjusted for splits and dividends. Risk-free rate 6.5% a year.',
    'For a three- or four-factor model on Indian data, the Indian Fama–French and momentum factors are published free by IIM Ahmedabad (Agarwalla, Jacob and Varma, 2013). Download the stock\'s returns with the CSV button and merge them with those factors.');
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, k), pC.el, pR.el, pB.el, h('div', { class: 's12' }, note)));
  const px = async (t) => { const [r] = await Promise.all([load('portal/px/' + t)]); const n = r.c.length; return new Map(cal.slice(r.s, r.s + n).map((d, i) => [d, r.a[i] ?? r.c[i]])); };
  const key = (d, fq) => (fq === 'D' ? d : fq === 'M' ? d.slice(0, 7) : (() => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); })());
  async function upd() {
    const [a, b] = await Promise.all([px(st.t), px(st.m)]);
    const last = cal[cal.length - 1]; const from = new Date(last); from.setFullYear(from.getFullYear() - st.yrs);
    const fs = from.toISOString().slice(0, 10);
    const per = new Map();
    for (const d of cal) { if (d < fs || !a.get(d) || !b.get(d)) continue; per.set(key(d, st.freq), [d, a.get(d), b.get(d)]); }
    const pts = [...per.values()];
    const N = { D: 252, W: 52, M: 12 }[st.freq], rf = st.rf / N;
    const X = [], Y = [], D = [];
    for (let i = 1; i < pts.length; i++) { X.push(pts[i][2] / pts[i - 1][2] - 1 - rf); Y.push(pts[i][1] / pts[i - 1][1] - 1 - rf); D.push(pts[i][0]); }
    const n = X.length;
    const mx = M.mean(X), my = M.mean(Y);
    let sxx = 0, sxy = 0; for (let i = 0; i < n; i++) { sxx += (X[i] - mx) ** 2; sxy += (X[i] - mx) * (Y[i] - my); }
    const beta = sxy / sxx, alpha = my - beta * mx;
    const res = Y.map((y, i) => y - alpha - beta * X[i]);
    const s2 = res.reduce((s, e) => s + e * e, 0) / (n - 2);
    const seB = Math.sqrt(s2 / sxx), seA = Math.sqrt(s2 * (1 / n + mx * mx / sxx));
    const sst = Y.reduce((s, y) => s + (y - my) ** 2, 0), r2 = 1 - res.reduce((s, e) => s + e * e, 0) / sst;
    const pval = (t) => 2 * (1 - M.normCdf(Math.abs(t)));
    k.update([
      { l: 'Beta', v: f(beta), d: `t = ${f(beta / seB)}`, tone: '' },
      { l: 'Alpha, annualised', v: spct(alpha * N), d: `t = ${f(alpha / seA)}, p = ${f(pval(alpha / seA), 3)}`, tone: alpha > 0 ? 'pos' : 'neg' },
      { l: 'R²', v: f(r2, 3), d: 'share of variance from the market' },
      { l: 'Idiosyncratic volatility', v: pct(Math.sqrt(s2 * N)), d: 'not explained by the market' },
      { l: 'Observations', v: String(n), d: `${D[0]} to ${D[n - 1]}` },
    ]);
    draw(c1, [dots(X.map((x) => x * 100), Y.map((y) => y * 100), 'Periods', c.c[0], { marker: { color: c.c[0], size: 6, opacity: 0.6 }, text: D, hovertemplate: '%{text}<br>Market %{x:.2f}%<br>Stock %{y:.2f}%<extra></extra>' }),
      line([Math.min(...X) * 100, Math.max(...X) * 100], [(alpha + beta * Math.min(...X)) * 100, (alpha + beta * Math.max(...X)) * 100], 'Fitted line', c.accent)],
    { xaxis: { title: { text: 'Market excess return (%)' } }, yaxis: { title: { text: 'Stock excess return (%)' } }, showlegend: false });
    pR.body.innerHTML = '';
    pR.body.append(table({ columns: [{ key: 'k', label: '' }, { key: 'v', label: 'Estimate', num: true }, { key: 'se', label: 'Std error', num: true }, { key: 't', label: 't-stat', num: true }, { key: 'p', label: 'p-value', num: true }],
      rows: [{ k: 'α (per period)', v: f(alpha, 5), se: f(seA, 5), t: f(alpha / seA), p: f(pval(alpha / seA), 3) }, { k: 'β', v: f(beta, 4), se: f(seB, 4), t: f(beta / seB), p: f(pval(beta / seB), 3) }], maxHeight: 0 }),
    read(`β of ${f(beta)} means a 1% move in the market came with a ${f(beta)}% move in ${st.t} on average. ${Math.abs(alpha / seA) < 1.96 ? 'Alpha is not statistically different from zero at 5%.' : 'Alpha is statistically different from zero at 5%, but check it over other windows before trusting it.'}`),
    h('div', { style: { marginTop: '8px' } }, button('CSV of returns', () => downloadCSV(`finzoid_capm_${st.t}_${st.freq}.csv`, D.map((d, i) => [d, +Y[i].toFixed(6), +X[i].toFixed(6)]), ['date', `${st.t}_excess`, `${st.m}_excess`]), 'sm')));
    const w = Math.max(10, Math.round(n / st.yrs)); const rb = [], rd = [];
    for (let i = w; i <= n; i++) { const xs = X.slice(i - w, i), ys = Y.slice(i - w, i); const a_ = M.mean(xs), b_ = M.mean(ys); let q = 0, p = 0; for (let j = 0; j < w; j++) { q += (xs[j] - a_) ** 2; p += (xs[j] - a_) * (ys[j] - b_); } rb.push(p / q); rd.push(D[i - 1]); }
    draw(c2, [line(rd, rb, 'Rolling beta', c.accent)], { yaxis: { title: { text: 'Beta' } }, showlegend: false, shapes: [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 1, y1: 1, line: { color: c.faint, dash: 'dot', width: 1 } }] });
  }
  upd();
}

// ------------------------------------------------------------------ load from code
export async function api(root) {
  const base = location.origin + location.pathname.replace(/index\.html$/, '');
  const code = (t) => h('pre', { class: 'code' }, t);
  const p0 = panel({ title: 'FinZoid for Python', sub: 'Data, portfolio numbers and paper trading in one library', span: 12 });
  p0.body.append(read('Install it with one line. It reads the same data as this website, computes portfolio numbers the way the Portfolio page does, and runs paper-trading accounts under the website\'s rules (fills only at prices published after the order, real charges). No key and no sign-up. <a href="https://pypi.org/project/finzoid/" target="_blank" rel="noopener">PyPI page</a> and <a href="https://github.com/SumukhaNayak/finzoid/tree/main/python" target="_blank" rel="noopener">full guide</a>.'),
    code(`pip install finzoid

import finzoid as fz
fz.prices("RELIANCE")                 # daily OHLCV since 2015
fz.quote("NIFTY50")                   # delayed quote
fz.iv(); fz.credit_watch(); fz.news() # IV rank, default probabilities, sentiment

P = fz.Portfolio({"HDFCBANK": 50, "TCS": 10, "GOLDBEES": 400})   # quantities you hold
P.stats(); P.var(0.99)

acct = fz.PaperAccount("in")          # Rs 10 lakh of virtual money
acct.buy("INFY", 10); acct.buy("ITC", 50, limit=400)
acct.update(); acct.positions()`));
  const p1 = panel({ title: 'Every file has a fixed web address', span: 12 });
  p1.body.append(read(`The data behind FinZoid is plain JSON at <code>${base}data/…</code>, refreshed every weekday evening. You can read it straight from Python, R or Excel, with no key and no sign-up. Please keep requests reasonable (once a day is plenty) and cite NSE or Yahoo Finance and FinZoid.`));
  const files = [
    ['portal/universe.json', 'List of every series (indices, NIFTY 500 companies, ETFs, gold, USD/INR): ticker, name, group, sector, first and last date'],
    ['portal/cal.json', 'Trading calendar; px files start at index s of this list'],
    ['portal/px/RELIANCE.json', 'Daily open, high, low, close, adjusted close and volume for one ticker'],
    ['portal/fo/fut/NIFTY.json', 'One year of futures: near, next and far month, OI and volume'],
    ['portal/fo/idx_stats.json', 'NIFTY and Bank Nifty PCR, max pain and ATM IV by day'],
    ['portal/cm_latest.json', 'Whole cash market for the latest day'],
    ['insights/iv_latest.json', 'IV, IV rank, percentile, skew and term structure for every F&O underlying'],
    ['insights/flows.json', 'FII, DII, Pro and Client open interest by day'],
    ['insights/volfc.json', 'Volatility forecasts and their scoreboard'],
    ['insights/credit_watch.json', 'Daily Merton PD for 122 companies'],
    ['insights/mf/index.json', 'Mutual fund list; NAVs in insights/mf/<code>.json'],
    ['news.json', 'Headlines with FinBERT and lexicon scores and stock reactions'],
    ['us/index.json', '46 US large caps and ETFs: last close, previous close, close a year ago'],
    ['us/cal.json', 'US trading calendar; us/px files line up with it'],
    ['us/px/AAPL.json', 'Daily close and adjusted close for one US symbol since 2022'],
    ['insights/algo/backtest.json', 'Algo Trader walk-forward backtest: equity curves, statistics, folds, feature importance'],
    ['insights/algo/live.json', 'Algo Trader live paper books (open positions after a 5-day delay)'],
    ['insights/brief.json', 'The evening risk report as data'],
  ];
  const p2 = panel({ title: 'Files', span: 12, flush: true });
  p2.body.append(table({ columns: [{ key: 'f', label: 'Path', fmt: (v) => h('a', { href: `${base}data/${v}`, target: '_blank', rel: 'noopener' }, v) }, { key: 'd', label: 'Contents' }], rows: files.map(([f_, d]) => ({ f: f_, d })), maxHeight: 0 }));
  const p3 = panel({ title: 'Python (pandas)', span: 6 });
  p3.body.append(code(`import pandas as pd, requests

BASE = "${base}data/"
cal = requests.get(BASE + "portal/cal.json").json()
px = requests.get(BASE + "portal/px/RELIANCE.json").json()

n = len(px["c"])
df = pd.DataFrame({k: px[k] for k in "ohlcav"},
                  index=pd.to_datetime(cal[px["s"]:px["s"] + n]))
df.columns = ["open", "high", "low", "close", "adj_close", "volume"]
df["ret"] = df.adj_close.pct_change()
print(df.tail())
print("annualised vol:", df.ret.std() * 252 ** 0.5)`));
  const p4 = panel({ title: 'Excel (Power Query)', span: 6 });
  p4.body.append(read('Data → Get Data → From Other Sources → From Web, paste an address from the table, then in Power Query choose <b>To Table</b> and expand the lists. For a ready table, download a CSV from the Prices and returns tab instead; it opens directly in Excel.'),
    code(`let
  Source = Json.Document(Web.Contents("${base}data/insights/iv_latest.json")),
  Rows = Record.ToTable(Source[rows]),
  Out = Table.ExpandRecordColumn(Rows, "Value",
        {"S","iv","rank","pct","skew","rv20","vrp"})
in
  Out`));
  const p5 = panel({ title: 'R', span: 12 });
  p5.body.append(code(`library(jsonlite)
base <- "${base}data/"
cal <- fromJSON(paste0(base, "portal/cal.json"))
px  <- fromJSON(paste0(base, "portal/px/INFY.json"))
n <- length(px$c)
d <- data.frame(date = as.Date(cal[(px$s + 1):(px$s + n)]), adj = px$a)
d$ret <- c(NA, diff(log(d$adj)))
sd(d$ret, na.rm = TRUE) * sqrt(252)`));
  root.append(h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el, p4.el, p5.el));
}
