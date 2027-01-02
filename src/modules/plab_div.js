// Portfolio → Dividends: what the holdings paid over the last year and the last five years, and ex-dates coming up.
// Amounts come from the step between Yahoo's adjusted and plain closes on each ex-date (lib/divs.js).
import { h, panel, kpis, table, read, chartBox, downloadCSV, button } from '../lib/ui.js';
import { draw, bars } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { rs, pct } from '../lib/format.js';
import { dividendsFrom } from '../lib/divs.js';

const todayIST = () => new Date(Date.now() + 19800e3).toISOString().slice(0, 10);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sd = (d) => (d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '–');

export async function divTab(root, P, c, { getLab }) {
  const lab = getLab(), today = todayIST();
  const yearAgo = new Date(Date.parse(today) - 365 * 864e5).toISOString().slice(0, 10);
  const stocks = (lab.h || []).filter((x) => !x.id.startsWith('MF:') && !x.id.startsWith('US:'));
  const skipped = (lab.h || []).length - stocks.length;
  if (!stocks.length) { root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, read('This tab covers Indian shares and ETFs. Your portfolio has none, so there is nothing to show.')))); return; }
  const [cal, fund] = await Promise.all([load('portal/cal'), load('insights/fund').catch(() => null)]);
  const tot = (lab.h || []).reduce((a, x) => a + (+x.w || 0), 0) || 1;
  const rows = await Promise.all(stocks.map(async (x) => {
    const raw = await load('portal/px/' + x.id).catch(() => null);
    if (!raw) return null;
    let k = raw.c.length - 1; while (k > 0 && !(raw.c[k] > 0)) k--;
    const last = raw.c[k]; if (!(last > 0)) return null;
    const q = (lab.mode || 'q') === 'q' && x.q > 0 ? x.q : (lab.value || 1000000) * (x.w || 0) / tot / last;
    const D = dividendsFrom(raw, cal);
    const yr = D.filter((d) => d.d > yearAgo && d.d <= today), ps = yr.reduce((a, d) => a + d.amt, 0);
    const f = fund && fund.rows ? fund.rows[x.id] || {} : {};
    const next = f.div_d && f.div_d > today ? { d: f.div_d, amt: f.div || null } : null;
    const byYear = {}; for (const d of D) { const y = +d.d.slice(0, 4); byYear[y] = (byYear[y] || 0) + d.amt; }
    return { id: x.id, q, last, value: q * last, cost: x.p > 0 ? x.p : null, ps, amt: ps * q, yld: ps / last, yoc: x.p > 0 ? ps / x.p : null, n: yr.length, lastEx: D.length ? D[D.length - 1] : null, next, yr, byYear };
  }));
  const R = rows.filter(Boolean);
  const totAmt = R.reduce((a, r) => a + r.amt, 0), totVal = R.reduce((a, r) => a + r.value, 0);
  const withCost = R.filter((r) => r.cost), costVal = withCost.reduce((a, r) => a + r.cost * r.q, 0), costAmt = withCost.reduce((a, r) => a + r.amt, 0);
  const payers = R.filter((r) => r.n > 0).length;
  const out = h('div', { class: 'grid' });
  out.append(h('div', { class: 's12' }, kpis([
    { l: 'Dividends over the last 12 months', v: rs(totAmt), d: `on what you hold today, if held all year` },
    { l: 'Yield on today\'s value', v: pct(totVal ? totAmt / totVal : 0, 2), d: `${rs(totVal)} in shares and ETFs` },
    { l: 'Yield on what you paid', v: withCost.length ? pct(costAmt / costVal, 2) : '–', d: withCost.length ? `${withCost.length} holding${withCost.length > 1 ? 's' : ''} with a buy price` : 'add buy prices in Profit and loss' },
    { l: 'Holdings that paid', v: `${payers} of ${R.length}`, d: skipped ? `${skipped} fund or US holding${skipped > 1 ? 's' : ''} left out` : '' },
  ])));
  // by month of the ex-date
  const months = []; for (let k = 11; k >= 0; k--) { const t = new Date(Date.parse(today.slice(0, 7) + '-01') ); t.setUTCMonth(t.getUTCMonth() - k); months.push(t.toISOString().slice(0, 7)); }
  const perM = months.map((m) => R.reduce((a, r) => a + r.yr.filter((d) => d.d.startsWith(m)).reduce((s, d) => s + d.amt * r.q, 0), 0));
  const p1 = panel({ title: 'By month', sub: 'Dividends by the month of the ex-date; the money reaches your bank about a month later', span: 7 }), c1 = chartBox(); p1.body.append(c1);
  // by calendar year for the shares you hold today
  const ys = []; for (let y = +today.slice(0, 4) - 5; y <= +today.slice(0, 4) - 1; y++) ys.push(y);
  const perY = ys.map((y) => R.reduce((a, r) => a + (r.byYear[y] || 0) * r.q, 0));
  const p2 = panel({ title: 'By year', sub: 'What today\'s holdings would have paid in each calendar year', span: 5 }), c2 = chartBox(); p2.body.append(c2);
  const up = R.filter((r) => r.next).sort((a, b) => a.next.d.localeCompare(b.next.d));
  const cols = [{ key: 'id', label: 'Stock' }, { key: 'q', label: 'Shares', num: true, fmt: (v) => (Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : v.toFixed(2)) }, { key: 'ps', label: 'Per share, 12 months', num: true, fmt: (v) => rs(v, 2) },
    { key: 'amt', label: 'Your dividends', num: true, fmt: (v) => rs(v) }, { key: 'yld', label: 'Yield', num: true, fmt: (v) => pct(v, 2) }, { key: 'yoc', label: 'Yield on cost', num: true, fmt: (v) => (v == null ? '–' : pct(v, 2)) },
    { key: 'lastD', label: 'Last ex-date', fmt: (v) => sd(v) }, { key: 'nextD', label: 'Next ex-date', fmt: (v, r) => (v ? sd(v) + (r.nextAmt ? ` (Rs ${r.nextAmt})` : '') : '–') }];
  const tRows = R.map((r) => ({ id: r.id, q: r.q, ps: r.ps, amt: r.amt, yld: r.yld, yoc: r.yoc, lastD: r.lastEx ? r.lastEx.d : null, nextD: r.next ? r.next.d : null, nextAmt: r.next ? r.next.amt : null }));
  const p3 = panel({ title: 'Each holding', span: 12, flush: true, actions: [button('Download (CSV)', () => downloadCSV('finzoid-dividends.csv', tRows, cols))] });
  p3.body.append(table({ columns: cols, rows: tRows, initialSort: ['amt', -1] }));
  out.append(p1.el, p2.el, p3.el);
  if (up.length) {
    const p4 = panel({ title: 'Ex-dates coming up', sub: 'You must hold the shares at the close of the day before the ex-date to get the dividend', span: 12 });
    p4.body.append(h('ul', { class: 'hl' }, ...up.map((r) => h('li', {}, `${r.id}: ex-date ${sd(r.next.d)}${r.next.amt ? `, Rs ${r.next.amt} a share, about ${rs(r.next.amt * r.q)} on your ${Math.round(r.q)} shares` : ''}`))));
    out.append(p4.el);
  }
  out.append(h('div', { class: 's12' }, read(
    '<b>How the amounts are found.</b> On an ex-date the price drops by about the dividend. Adjusted prices take that drop out, so the gap between the adjusted and the plain price on that day gives the dividend per share. Amounts are per share as the stock trades today, after any later split or bonus, and match the declared dividends to within a few paise.',
    '<b>Assumptions.</b> The totals use the shares you hold today as if you had held them all along. Dividends you actually received depend on when you bought. Mutual funds and US stocks are left out.',
    '<b>Tax.</b> Dividends are added to your income and taxed at your slab. A company deducts 10% TDS when it pays you more than Rs 10,000 in a financial year, and you can claim that back against your tax.')));
  root.append(out);
  draw(c1, [bars(months.map((m) => MON[+m.slice(5, 7) - 1] + ' ' + m.slice(2, 4)), perM, 'Dividends', c.accent, { hovertemplate: '%{x}<br>Rs %{y:,.0f}<extra></extra>' })], { yaxis: { title: { text: 'Rs' } }, showlegend: false });
  draw(c2, [bars(ys.map(String), perY, 'Dividends', c.c[0], { hovertemplate: '%{x}<br>Rs %{y:,.0f}<extra></extra>' })], { yaxis: { title: { text: 'Rs' } }, xaxis: { type: 'category' }, showlegend: false });
}
