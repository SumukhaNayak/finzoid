// Tax: old or new regime with capital gains, capital gains from a broker tradebook (FIFO, grandfathering, intraday
// kept apart, set-off of losses) and tax harvesting ideas. Everything is worked out in the browser; the tradebook is
// kept only on this device.
import { h, panel, kpis, table, read, chartBox, numInput, select, check, button, downloadCSV } from '../lib/ui.js';
import { draw, colors, line, dots } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { parseCSV } from '../lib/brokercsv.js';
import { ready as liveReady, quote } from '../lib/live.js';
import * as T from '../lib/tax.js';

export const meta = {
  title: 'Tax',
  sub: 'Old or new regime with your capital gains, the capital gains in your broker\'s tradebook, and legal ways to lower this year\'s tax on shares. Worked out on your device.',
  tabs: [['income', 'Old or new regime'], ['gains', 'Capital gains from trades'], ['harvest', 'Tax harvesting']],
};

const KEY = 'finzoid-tax';
const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const put = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...get(), ...x })); } catch (e) { /* private mode */ } };
const R = (v) => (Number.isFinite(v) ? 'Rs ' + (Math.round(v) || 0).toLocaleString('en-IN') : '–');
const SR = (v) => (Number.isFinite(v) ? (Math.round(v) < 0 ? '−Rs ' : 'Rs ') + Math.abs(Math.round(v)).toLocaleString('en-IN') : '–');
const P = (v, d = 1) => (Number.isFinite(v) ? (v * 100).toFixed(d) + '%' : '–');

export async function render(root, tab) {
  if (tab === 'gains') return gains(root);
  if (tab === 'harvest') return harvestTab(root);
  return income(root);
}

// ================================================================= old or new regime
const IDEF = { age: '<60', salary: 1500000, basic: 600000, hra: 0, rent: 0, metro: true, profTax: 2500, empNps: 0, other: 0, savInt: 10000, stcg: 0, ltcg: 0, stcgSlab: 0, ltcgOther: 0, c80: 150000, d80: 25000, nps1b: 0, homeInt: 0, e80: 0 };
function income(root) {
  const c = colors();
  const I = { ...IDEF, ...(get().I || {}) };
  const out = h('div', { class: 'grid' });
  const num = (k, label, tip) => numInput({ label, value: I[k], step: 1000, suffix: 'Rs a year', tip, onChange: (v) => { I[k] = Math.max(0, v || 0); go(); } });
  const group = (title, ...kids) => h('div', {}, h('div', { class: 'faint sl-sub' }, title), h('div', { class: 'controls row' }, ...kids));
  const pIn = panel({ title: 'Your income this year', sub: 'FY 2026-27 (1 April 2026 to 31 March 2027), resident individual', span: 12 });
  pIn.body.append(
    h('div', { style: { maxWidth: '260px' } }, group('About you', select({ label: 'Age', options: [['<60', 'Below 60'], ['60-80', '60 to 79'], ['80+', '80 or more']], value: I.age, onChange: (v) => { I.age = v; go(); } }))),
    group('Salary', num('salary', 'Gross salary', 'Everything your employer pays you in the year before tax, including HRA, bonus and allowances.'), num('basic', 'Basic pay and DA', 'Used for the HRA exemption and the employer NPS limit.'), num('hra', 'HRA received'), num('rent', 'Rent you pay'),
      check({ label: 'I live in Delhi, Mumbai, Kolkata or Chennai', value: I.metro, onChange: (v) => { I.metro = v; go(); } }), num('profTax', 'Professional tax'), num('empNps', 'Employer\'s NPS contribution', 'Deductible in both regimes, up to 14% of basic pay in the new regime and 10% in the old.')),
    group('Other income', num('other', 'Interest, dividends and other income', 'Fixed-deposit interest, dividends, freelance income after expenses. Taxed at your slab rate.'), num('savInt', 'Savings account interest')),
    group('Gains on shares and funds sold this year', num('stcg', 'Short-term gains on shares and equity funds', 'Held 12 months or less, sold on an exchange with STT paid. Taxed at 20%. Use the "Capital gains from trades" tab to work this out from your tradebook.'),
      num('ltcg', 'Long-term gains on shares and equity funds', 'Held more than 12 months. The first Rs 1.25 lakh of the year is free; the rest is taxed at 12.5%.'), num('stcgSlab', 'Short-term gains on other assets', 'For example debt funds bought after 1 April 2023, or gold held less than two years. Taxed at your slab rate.'), num('ltcgOther', 'Long-term gains on other assets', 'For example property, gold or unlisted shares held long enough. Taxed at 12.5% without indexation.')),
    group('Deductions (old regime only)', num('c80', '80C: PF, PPF, ELSS, life insurance, home loan principal', 'Up to Rs 1.5 lakh.'), num('d80', '80D: health insurance', 'Up to Rs 25,000 for yourself and family (Rs 50,000 if you are a senior citizen), plus the same again for parents.'), num('nps1b', 'Your own extra NPS, 80CCD(1B)', 'Up to Rs 50,000 over the 80C limit.'), num('homeInt', 'Home loan interest, own home', 'Up to Rs 2 lakh.'), num('e80', '80E: education loan interest and other deductions')),
    h('div', { class: 'row-flex', style: { marginTop: '10px' } }, button('Reset', () => { put({ I: IDEF }); root.innerHTML = ''; income(root); })));
  root.append(h('div', { class: 'grid' }, pIn.el), out);
  function go() {
    put({ I });
    const n = T.incomeTax(I, 'new'), o = T.incomeTax(I, 'old'), be = T.breakEven(I);
    const better = n.tax <= o.tax ? 'new' : 'old', save = Math.abs(n.tax - o.tax);
    const gross = (I.salary || 0) + (I.other || 0) + (I.savInt || 0) + (I.stcg || 0) + (I.ltcg || 0) + (I.stcgSlab || 0) + (I.ltcgOther || 0);
    out.innerHTML = '';
    out.append(h('div', { class: 's12' }, kpis([
      { l: 'New regime', v: R(n.tax), d: `${P(gross ? n.tax / gross : 0)} of your income`, tone: better === 'new' ? 'pos' : '' },
      { l: 'Old regime', v: R(o.tax), d: `${P(gross ? o.tax / gross : 0)} of your income`, tone: better === 'old' ? 'pos' : '' },
      { l: 'Lower tax', v: save < 1 ? 'Same in both' : `${better === 'new' ? 'New' : 'Old'} regime`, d: save < 1 ? '' : `saves ${R(save)} a year` },
      { l: 'Old regime wins if deductions rise by', v: be.now === 'old' ? 'Already wins' : be.extra == null ? 'Never' : R(be.extra), tip: 'How much more you would need in old-regime deductions (80C, 80D, home loan interest and the rest) for both regimes to give the same tax.' },
      { l: 'Monthly tax (TDS) in the better regime', v: R(Math.min(n.tax, o.tax) / 12), d: 'Spread evenly over 12 months' },
    ])));
    const rows = [
      ['Salary after standard deduction, HRA and professional tax', Math.max(0, I.salary - n.stdDed), Math.max(0, I.salary - o.stdDed - o.hra - o.prof)],
      ['Standard deduction', n.stdDed, o.stdDed], ['HRA exemption', n.hra, o.hra], ['Home loan interest (set off)', -n.house, -o.house],
      ['Deductions (80C, 80D, NPS and others)', n.dedTotal, o.dedTotal], ['Income taxed at slab rates', n.normal, o.normal],
      ['Tax at slab rates', n.tNormal, o.tNormal], ['Tax on short-term equity gains (20%)', n.tStcg, o.tStcg], ['Long-term equity gains free of tax', n.exemptLtcg, o.exemptLtcg],
      ['Tax on long-term gains (12.5%)', n.tLtcg, o.tLtcg], ['Rebate and marginal relief', -(n.rebate + n.relief), -(o.rebate + o.relief)], ['Surcharge', n.surcharge, o.surcharge],
      ['Health and education cess (4%)', n.cess, o.cess], ['Total tax', n.tax, o.tax],
    ].map(([k, a, b]) => ({ k, a, b }));
    const p1 = panel({ title: 'Line by line', span: 7, flush: true });
    p1.body.append(table({ columns: [{ key: 'k', label: '' }, { key: 'a', label: 'New regime', num: true, fmt: SR }, { key: 'b', label: 'Old regime', num: true, fmt: SR }], rows, maxHeight: 0, rowClass: (r) => (r.k === 'Total tax' ? 'hl' : '') }));
    const p2 = panel({ title: 'Tax at other salaries', sub: 'Your other inputs kept the same', span: 5 }), c2 = chartBox('tall'); p2.body.append(c2);
    out.append(p1.el, p2.el, h('div', { class: 's12' }, read(
      '<b>How this is worked out.</b> Rates for FY 2026-27 are those of the Finance Act 2025, which Budget 2026 kept. New regime: nil up to Rs 4 lakh, then 5%, 10%, 15%, 20% and 25% for each further Rs 4 lakh, and 30% above Rs 24 lakh, with a standard deduction of Rs 75,000 and a rebate of up to Rs 60,000 when total income is at most Rs 12 lakh (so salaries up to Rs 12.75 lakh pay nothing). Old regime: nil up to Rs 2.5 lakh (Rs 3 lakh from 60, Rs 5 lakh from 80), 5% to Rs 5 lakh, 20% to Rs 10 lakh and 30% above, with a standard deduction of Rs 50,000.',
      'Short-term gains on listed shares and equity funds are taxed at 20% and long-term gains at 12.5% above Rs 1.25 lakh, in both regimes. Deductions never reduce these gains, and the rebate cannot be used against them (in the old regime it can be used against the 20% tax on short-term gains). If your other income is below the basic exemption limit, the unused part is set against these gains first. Surcharge is 10% above Rs 50 lakh, 15% above Rs 1 crore and 25% above Rs 2 crore (37% above Rs 5 crore in the old regime), at most 15% on equity gains, with marginal relief.',
      '<b>Limits.</b> Marginal relief on the rebate is applied only when all income is taxed at slab rates. Agricultural income, losses carried forward, house rent received, business income and the special rules for NRIs are not included. This is an estimate for planning, not tax advice; check your final figures with the income tax department\'s own utility or a chartered accountant.')));
    const xs = []; for (let s = 300000; s <= 5000000; s += 50000) xs.push(s);
    const tn = xs.map((s) => T.incomeTax({ ...I, salary: s, basic: I.salary ? (I.basic * s) / I.salary : 0.4 * s }, 'new').tax), to = xs.map((s) => T.incomeTax({ ...I, salary: s, basic: I.salary ? (I.basic * s) / I.salary : 0.4 * s }, 'old').tax);
    draw(c2, [line(xs.map((x) => x / 1e5), tn, 'New regime', c.accent), line(xs.map((x) => x / 1e5), to, 'Old regime', c.c[0]), dots([I.salary / 1e5], [Math.min(n.tax, o.tax)], 'You', c.text, { marker: { size: 10, color: c.text } })],
      { xaxis: { title: { text: 'Gross salary, Rs lakh a year' } }, yaxis: { title: { text: 'Tax, Rs a year' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
  }
  go();
}

// ================================================================= tradebook shared by the two trade tabs
const SKEY = 'finzoid-tax-trades';
const getTrades = () => { try { return JSON.parse(localStorage.getItem(SKEY) || '[]'); } catch (e) { return []; } };
const setTrades = (t) => { try { localStorage.setItem(SKEY, JSON.stringify(t)); } catch (e) { /* private mode */ } };
let U = null;
async function universe() {
  if (!U) {
    const [u, cal, cm] = await Promise.all([load('portal/universe'), load('portal/cal'), load('portal/cm_latest').catch(() => null), liveReady().catch(() => null)]);
    U = { ids: new Set(u.series.map((s) => s.t)), name: new Map(u.series.map((s) => [s.t, s.n])), cal, byIsin: new Map((cm && cm.rows ? cm.rows : []).map((r) => [String(r[2]).toUpperCase(), r[0]])), px: new Map() };
  }
  return U;
}
const idOf = (t) => (U.byIsin.has(t.isin) ? U.byIsin.get(t.isin) : t.sym);
async function series(id) {
  if (!U.ids.has(id)) return null;
  if (!U.px.has(id)) U.px.set(id, load('portal/px/' + id).catch(() => null));
  return U.px.get(id);
}
// highest price on 31 Jan 2018 and the latest price, for the symbols in the tradebook
async function prices(trades) {
  await universe();
  const ids = [...new Set(trades.map(idOf))];
  const i18 = U.cal.indexOf('2018-01-31');
  const fmv = new Map(), last = new Map();
  await Promise.all(ids.map(async (id) => {
    const r = await series(id); if (!r) return;
    const k = i18 - r.s; if (k >= 0 && r.h && r.h[k] != null) fmv.set(id, r.h[k]);
    const q = quote(id); let p = null;
    for (let j = r.c.length - 1; j >= 0; j--) if (r.c[j] != null) { p = r.c[j]; break; }
    last.set(id, q && q.p ? q.p : p);
  }));
  const over = get().fmv || {};
  return { fmv: (s) => (over[s] != null ? over[s] : fmv.get(s) ?? null), rawFmv: fmv, last: (s) => last.get(s) ?? null, today: U.cal[U.cal.length - 1] };
}
function sample() {
  // a sample tradebook at real closing prices, so the tabs can be tried without a file (a price is given only for the intraday pair)
  return [
    ['2017-03-15', 'SBIN', 'buy', 300], ['2026-06-01', 'SBIN', 'sell', 150], ['2021-04-05', 'BAJFINANCE', 'buy', 200], ['2026-09-10', 'BAJFINANCE', 'sell', 100],
    ['2024-09-02', 'TCS', 'buy', 20], ['2025-06-02', 'TCS', 'sell', 20], ['2025-11-03', 'SUNPHARMA', 'buy', 50], ['2026-09-10', 'SUNPHARMA', 'sell', 50],
    ['2024-09-02', 'INFY', 'buy', 40], ['2026-04-06', 'WIPRO', 'buy', 300], ['2023-05-15', 'KOTAKBANK', 'buy', 100], ['2026-06-01', 'HINDUNILVR', 'buy', 20],
    ['2026-06-01', 'RELIANCE', 'buy', 20, 1315], ['2026-06-01', 'RELIANCE', 'sell', 20, 1322.5],
  ];
}
async function samplePriced() {
  await universe();
  const out = [];
  for (const [d, sym, side, q, price] of sample()) {
    const r = await series(sym); if (!r) continue;
    let i = U.cal.findIndex((x) => x >= d) - r.s; while (i < r.c.length && r.c[i] == null) i++;
    if (i < 0 || i >= r.c.length) continue;
    out.push({ date: U.cal[r.s + i], sym, isin: '', side, q, p: price || +r.c[i].toFixed(2), sample: true });
  }
  return out;
}

// the tradebook box: upload, sample, add one trade, clear
function bookBox(onChange) {
  const box = h('div');
  const fileIn = h('input', { type: 'file', accept: '.csv,text/csv,text/plain', style: { display: 'none' } });
  const msg = h('p', { class: 'faint' });
  fileIn.addEventListener('change', async () => {
    const fl = fileIn.files && fileIn.files[0]; fileIn.value = ''; if (!fl) return;
    try {
      if (/\.xlsx?$/i.test(fl.name)) throw new Error('This is an Excel file. Save it as CSV in Excel or Google Sheets, then choose the CSV.');
      const { trades, skipped } = T.parseTrades(parseCSV(await fl.text()));
      if (!trades.length) throw new Error('No share trades were found in the file.');
      const keep = getTrades().filter((t) => !t.sample);
      const key = (t) => [t.date, t.sym, t.side, t.q, t.p].join('|'), seen = new Set(keep.map(key));
      const add = trades.filter((t) => !seen.has(key(t)));
      setTrades([...keep, ...add]);
      msg.textContent = `${add.length} trades added from ${fl.name}${trades.length > add.length ? ` (${trades.length - add.length} were already here)` : ''}.${skipped.fo ? ` ${skipped.fo} futures and options rows were left out, because they are business income, not capital gains.` : ''}${skipped.bad ? ` ${skipped.bad} rows could not be read.` : ''}`;
      onChange();
    } catch (e) { msg.textContent = e.message; }
  });
  const d = h('input', { type: 'date', 'aria-label': 'Trade date' }), s = h('input', { type: 'text', placeholder: 'Symbol, e.g. INFY', 'aria-label': 'Symbol' }), side = select({ options: [['buy', 'Bought'], ['sell', 'Sold']], value: 'buy' }), q = h('input', { type: 'number', placeholder: 'Quantity', min: 1, 'aria-label': 'Quantity' }), p = h('input', { type: 'number', placeholder: 'Price per share', step: 'any', 'aria-label': 'Price' });
  const addOne = button('Add trade', () => {
    const t = { date: d.value, sym: s.value.trim().toUpperCase(), isin: '', side: side.get(), q: +q.value, p: +p.value };
    if (!t.date || !t.sym || !(t.q > 0) || !(t.p > 0)) { msg.textContent = 'Fill in the date, symbol, quantity and price.'; return; }
    setTrades([...getTrades().filter((x) => !x.sample), t]); msg.textContent = `Added: ${t.side === 'buy' ? 'bought' : 'sold'} ${t.q} ${t.sym} on ${t.date}.`; s.value = ''; q.value = ''; p.value = ''; onChange();
  });
  const n = getTrades().length, isSample = getTrades().some((t) => t.sample);
  box.append(
    h('p', {}, n ? `${n} trades on this device${isSample ? ' (the sample tradebook; your own file replaces it)' : ''}.` : 'Add your trades to see your capital gains. Download the tradebook for each financial year from your broker (for Zerodha: Console → Reports → Tradebook, segment Equity) as CSV, then choose the files here. You can choose several files one after another.'),
    h('div', { class: 'wl-bar' }, button('Choose tradebook files (CSV)', () => fileIn.click(), 'primary'), n && !isSample ? null : button('Try a sample tradebook', async () => { setTrades(await samplePriced()); onChange(); }),
      n ? button('Remove all trades from this device', () => { setTrades([]); onChange(); }) : null, fileIn),
    h('details', { class: 'tx-add' }, h('summary', {}, 'Add one trade by hand'), h('div', { class: 'tx-row' }, d, s, side, q, p, addOne)),
    msg,
    h('p', { class: 'faint' }, 'Your tradebook stays in this browser. It is not uploaded, not synced to your account and not seen by FinZoid.'));
  return box;
}

// ================================================================= capital gains from trades
async function gains(root) {
  const pBook = panel({ title: 'Your tradebook', span: 12 }), out = h('div', { class: 'grid' });
  root.append(h('div', { class: 'grid' }, pBook.el), out);
  const redraw = async () => { pBook.body.innerHTML = ''; pBook.body.append(bookBox(redraw)); await show(); };
  pBook.body.append(bookBox(redraw));
  await show();
  async function show() {
    out.innerHTML = '';
    const trades = getTrades(); if (!trades.length) return;
    const px = await prices(trades);
    const tr = trades.map((t) => ({ ...t, sym: idOf(t) }));
    const res = T.match(tr, px.fmv);
    const fys = [...new Set([...res.realised.map((r) => r.fy), ...res.intraday.map((r) => T.fyOf(r.date))])].sort();
    if (!fys.length) { out.append(h('div', { class: 's12' }, read('No sales yet, so there are no capital gains. Open the Tax harvesting tab to see your holdings.'))); return; }
    const st = get(); let fy = fys.includes(st.fy) ? st.fy : fys[fys.length - 1];
    const fsel = select({ label: 'Financial year', options: fys.map((f) => [f, `FY ${f}`]), value: fy, onChange: (v) => { put({ fy: v }); show(); } });
    const F = T.fyTax(res.realised, fy), intr = res.intraday.filter((x) => T.fyOf(x.date) === fy), ipnl = intr.reduce((a, x) => a + x.pnl, 0);
    out.append(h('div', { class: 's12 row-flex' }, fsel), h('div', { class: 's12' }, kpis([
      { l: 'Short-term gains', v: SR(F.st), d: 'Held 12 months or less', tone: F.st >= 0 ? 'pos' : 'neg' },
      { l: 'Long-term gains', v: SR(F.lt), d: `${R(F.exemptionUsed)} of the ${R(T.exemptionOf(fy))} exemption used`, tone: F.lt >= 0 ? 'pos' : 'neg' },
      { l: 'Tax on these gains', v: R(F.total), d: `${R(F.taxableSt)} short-term and ${R(F.taxableLt)} long-term taxable, with 4% cess` },
      { l: 'Losses to carry forward', v: R(Math.max(0, F.carryST + F.carryLT)), d: F.carryST + F.carryLT >= 1 ? 'Usable for 8 years if you file your return on time' : 'None' },
      { l: 'Intraday profit or loss', v: SR(ipnl), d: `${intr.length} day trades, taxed as business income`, tone: ipnl >= 0 ? 'pos' : 'neg' },
    ])));
    const rows = res.realised.filter((r) => r.fy === fy).sort((a, b) => (a.sellDate < b.sellDate ? -1 : 1)).map((r) => ({ ...r, name: U.name.get(r.sym) || r.sym }));
    const cols = [{ key: 'sym', label: 'Share' }, { key: 'buyDate', label: 'Bought' }, { key: 'sellDate', label: 'Sold' }, { key: 'q', label: 'Quantity', num: true, fmt: (v) => v.toLocaleString('en-IN') },
      { key: 'buy', label: 'Buy price', num: true, fmt: (v) => v.toFixed(2) }, { key: 'fmv', label: '31 Jan 2018 value', num: true, fmt: (v) => (v == null ? '' : v.toFixed(2)) }, { key: 'cost', label: 'Cost used', num: true, fmt: (v) => v.toFixed(2) },
      { key: 'sell', label: 'Sell price', num: true, fmt: (v) => v.toFixed(2) }, { key: 'gain', label: 'Gain', num: true, fmt: SR }, { key: 'term', label: 'Type', fmt: (v) => (v === 'LT' ? 'Long term' : 'Short term') }, { key: 'rate', label: 'Rate', num: true, fmt: (v) => P(v, 1) }];
    const lt = rows.filter((r) => r.term === 'LT');
    const s112 = () => downloadCSV(`finzoid-schedule-112A-FY${fy}.csv`, lt.map((r) => ({ isin: r.isin || '', name: r.name, q: r.q, sp: r.sell.toFixed(2), fv: (r.q * r.sell).toFixed(2), cost: (r.q * r.buy).toFixed(2), fmvps: r.fmv == null ? '' : r.fmv.toFixed(2), fmv: r.fmv == null ? '' : (r.q * r.fmv).toFixed(2), acq: (r.q * r.cost).toFixed(2), bal: (r.q * (r.sell - r.cost)).toFixed(2), bought: r.buyDate, sold: r.sellDate })),
      [{ key: 'isin', label: 'ISIN' }, { key: 'name', label: 'Name of the share or unit' }, { key: 'q', label: 'Number of shares or units' }, { key: 'sp', label: 'Sale price per share' }, { key: 'fv', label: 'Full value of consideration' }, { key: 'cost', label: 'Cost of acquisition without indexation' },
        { key: 'fmvps', label: 'Fair market value per share on 31 Jan 2018' }, { key: 'fmv', label: 'Total fair market value on 31 Jan 2018' }, { key: 'acq', label: 'Cost of acquisition used' }, { key: 'bal', label: 'Balance (gain)' }, { key: 'bought', label: 'Date bought' }, { key: 'sold', label: 'Date sold' }]);
    const p1 = panel({ title: `Every sale in FY ${fy}`, sub: 'Matched to your purchases first in, first out', span: 12, flush: true, actions: [button('Download all (CSV)', () => downloadCSV(`finzoid-capital-gains-FY${fy}.csv`, rows, cols)), lt.length ? button('Long-term sales in the ITR layout (CSV)', s112) : null].filter(Boolean) });
    p1.body.append(table({ columns: cols, rows, maxHeight: 420 }));
    out.append(p1.el);
    if (intr.length) {
      const p2 = panel({ title: 'Intraday trades', sub: 'Bought and sold on the same day', span: 12, flush: true });
      p2.body.append(table({ columns: [{ key: 'sym', label: 'Share' }, { key: 'date', label: 'Date' }, { key: 'q', label: 'Quantity', num: true }, { key: 'buy', label: 'Average buy', num: true, fmt: (v) => v.toFixed(2) }, { key: 'sell', label: 'Average sell', num: true, fmt: (v) => v.toFixed(2) }, { key: 'pnl', label: 'Profit or loss', num: true, fmt: SR }], rows: intr, maxHeight: 300 }));
      out.append(p2.el);
    }
    // grandfathered shares: the value used, with a box to correct it
    const pre = [...new Set(res.realised.filter((r) => r.fmv != null || (r.term === 'LT' && r.buyDate < '2018-02-01')).map((r) => r.sym))];
    if (pre.length) {
      const p3 = panel({ title: 'Shares bought before 1 February 2018', sub: 'Their cost can be raised to the highest price on 31 January 2018', span: 12 });
      const over = get().fmv || {};
      p3.body.append(h('p', { class: 'faint' }, 'For long-term sales of shares bought before 1 February 2018, the cost used is the higher of what you paid and the lower of the 31 January 2018 high and the sale price (grandfathering). The value below is the NSE high on that day from FinZoid\'s prices, adjusted for later splits and bonus issues. If your quantities are from before a split or bonus, type the official value instead.'),
        h('div', { class: 'controls row', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 260px))' } }, ...pre.map((s) => numInput({ label: `${s} on 31 Jan 2018`, value: over[s] ?? (px.rawFmv.get(s) != null ? +px.rawFmv.get(s).toFixed(2) : ''), step: 0.01, suffix: 'Rs', onChange: (v) => { const o = get().fmv || {}; if (v > 0) o[s] = v; else delete o[s]; put({ fmv: o }); show(); } }))));
      out.append(p3.el);
    }
    const warn = [];
    if (res.short.length) warn.push(`More shares were sold than bought in these files for ${[...new Set(res.short.map((x) => x.sym))].join(', ')}. The usual reasons are purchases before the first file, a split or bonus issue, shares received from a demerger, or shares moved from another broker. Those sales are left out; add the missing purchases by hand.`);
    const unknown = [...new Set(tr.map((t) => t.sym).filter((s) => !U.ids.has(s)))];
    if (unknown.length) warn.push(`${unknown.slice(0, 10).join(', ')}${unknown.length > 10 ? '…' : ''} are outside the NIFTY 500 on FinZoid, so no 31 January 2018 value or current price is available for them. Their gains are still worked out from your own prices.`);
    out.append(h('div', { class: 's12' }, read(...warn.map((w) => '<b>Check:</b> ' + w),
      'Gains are worked out on trade prices, matched first in, first out, as the income tax rules require for shares held in demat form. Short-term losses are set off against short-term gains and then long-term gains; long-term losses only against long-term gains; the Rs 1.25 lakh exemption goes to long-term gains (Rs 1 lakh before FY 2024-25). Sales before 23 July 2024 use the old rates of 15% and 10%. Brokerage can be deducted from the gain but is not in a tradebook, and STT cannot be deducted; surcharge is not included. Bonus shares, splits, demergers, mergers and buybacks need their own adjustments. This is a worksheet to check your broker\'s tax report, not a filed return.')));
  }
}

// ================================================================= tax harvesting
async function harvestTab(root) {
  const pBook = panel({ title: 'Your tradebook', span: 12 }), out = h('div', { class: 'grid' });
  root.append(h('div', { class: 'grid' }, pBook.el), out);
  const redraw = async () => { pBook.body.innerHTML = ''; pBook.body.append(bookBox(redraw)); await show(); };
  pBook.body.append(bookBox(redraw));
  await show();
  async function show() {
    out.innerHTML = '';
    const trades = getTrades(); if (!trades.length) return;
    const px = await prices(trades);
    const res = T.match(trades.map((t) => ({ ...t, sym: idOf(t) })), px.fmv);
    const today = px.today, fy = T.fyOf(today);
    const H = T.harvest(res, fy, today, px.last, px.fmv);
    const B = H.base, lossSum = H.losses.reduce((a, x) => a + x.gain, 0);
    const daysLeft = Math.round((Date.parse(`${+fy.slice(0, 4) + 1}-03-31`) - Date.parse(today)) / 864e5);
    out.append(h('div', { class: 's12' }, kpis([
      { l: `Tax on gains so far, FY ${fy}`, v: R(B.total), d: `Short-term ${SR(B.st)}, long-term ${SR(B.lt)}` },
      { l: 'Long-term exemption left', v: R(B.exemptionLeft), d: `Of ${R(T.exemptionOf(fy))} for the year` },
      { l: 'Unrealised losses', v: SR(lossSum), d: `${H.losses.length} lots at today's prices`, tone: lossSum < 0 ? 'neg' : '' },
      { l: 'Tax saved by booking them all', v: R(H.allLoss), d: 'This year; losses not used are carried forward' },
      { l: 'Days left in this financial year', v: String(Math.max(0, daysLeft)), d: `Until 31 March ${+fy.slice(0, 4) + 1}` },
    ])));
    const cLoss = [{ key: 'sym', label: 'Share' }, { key: 'date', label: 'Bought' }, { key: 'q', label: 'Quantity', num: true, fmt: (v) => v.toLocaleString('en-IN') }, { key: 'cost', label: 'Cost', num: true, fmt: (v) => v.toFixed(2) }, { key: 'price', label: 'Price now', num: true, fmt: (v) => v.toFixed(2) },
      { key: 'gain', label: 'Loss if sold', num: true, fmt: SR }, { key: 'term', label: 'Type if sold today', fmt: (v) => (v === 'LT' ? 'Long term' : 'Short term') }, { key: 'saves', label: 'Tax it saves this year', num: true, fmt: R }, { key: 'cost2', label: 'Charges to sell and buy back', num: true, fmt: R }];
    const p1 = panel({ title: 'Book a loss to lower this year\'s tax', sub: 'Sell a share that is below your cost and buy it back on the next trading day', span: 12, flush: true });
    p1.body.append(H.losses.length ? table({ columns: cLoss, rows: H.losses, maxHeight: 360, initialSort: ['saves', -1] }) : h('p', { class: 'faint', style: { padding: '12px' } }, 'None of your holdings is below its cost at today\'s prices.'));
    const cGain = [{ key: 'sym', label: 'Share' }, { key: 'date', label: 'Bought' }, { key: 'qSell', label: 'Sell and buy back', num: true, fmt: (v) => v.toLocaleString('en-IN') + ' shares' }, { key: 'book', label: 'Gain booked free of tax', num: true, fmt: R },
      { key: 'later', label: 'Tax it avoids later', num: true, fmt: R }, { key: 'cost2', label: 'Charges', num: true, fmt: R }];
    const p2 = panel({ title: 'Use the long-term exemption before it lapses', sub: B.exemptionLeft >= 100 ? `Up to ${R(B.exemptionLeft)} of long-term gain can still be booked this year without tax; booking it raises your cost for the future` : 'Long-term gains up to the yearly exemption can be booked without tax; booking them raises your cost for the future', span: 12, flush: true });
    p2.body.append(H.gains.length ? table({ columns: cGain, rows: H.gains, maxHeight: 300 }) : h('p', { class: 'faint', style: { padding: '12px' } }, B.exemptionLeft < 100 ? 'The exemption for this year is already used.' : 'None of your long-term holdings has a gain at today\'s prices.'));
    // lots about to turn long-term: selling them a little later changes the rate
    const soon = H.lots.filter((x) => x.term === 'ST').map((x) => ({ ...x, lt: `${+x.date.slice(0, 4) + 1}${x.date.slice(4)}`, wait: Math.round((Date.parse(`${+x.date.slice(0, 4) + 1}${x.date.slice(4)}`) - Date.parse(today)) / 864e5) + 1 })).sort((a, b) => a.wait - b.wait);
    const p3 = panel({ title: 'Every holding', sub: 'At today\'s prices; short-term holdings show when they turn long-term', span: 12, flush: true });
    const all = [...H.lots.filter((x) => x.term === 'LT').map((x) => ({ ...x, when: 'Long term now' })), ...soon.map((x) => ({ ...x, when: `Long term in ${x.wait} days` }))];
    p3.body.append(table({ columns: [{ key: 'sym', label: 'Share' }, { key: 'date', label: 'Bought' }, { key: 'q', label: 'Quantity', num: true, fmt: (v) => v.toLocaleString('en-IN') }, { key: 'cost', label: 'Cost', num: true, fmt: (v) => v.toFixed(2) }, { key: 'price', label: 'Price now', num: true, fmt: (v) => v.toFixed(2) }, { key: 'gain', label: 'Gain if sold', num: true, fmt: SR }, { key: 'when', label: 'Holding period' }], rows: all, maxHeight: 360 }));
    out.append(p1.el, p2.el, p3.el, h('div', { class: 's12' }, read(
      '<b>How these ideas work.</b> Selling a share at a loss creates a capital loss that lowers the tax on gains booked in the same year; buying it back keeps your position. Selling a long-term holding with a gain of up to the unused exemption books that gain free of tax, and buying it back raises your cost, so a later sale is taxed on less. Charges include STT of 0.1% on each side, stamp duty, exchange and SEBI fees with GST and the depository charge, with no brokerage.',
      'India\'s income tax law has no specific wash-sale rule today, so selling and buying back is widely used. Many brokers treat a sell and a buy of the same share on the same day as an intraday trade, so buy back on the next trading day, and expect the price to move in between. A short-term lot that turns long-term within a few weeks may be worth holding until then, because the rate falls from 20% to 12.5%.',
      'These are calculations on your own trades, not advice to buy or sell. Prices are today\'s delayed or closing prices. Check with your broker\'s tax report or a chartered accountant before acting.')));
  }
}
