// Calculators → Small savings: PPF, SSY, NSC, KVP, SCSS and Post Office MIS at the government's rates for January to March 2027.
import { h, panel, kpis, table, read, select, numInput, chartBox } from '../lib/ui.js';
import { draw, colors, bars } from '../lib/chart.js';
import { rs, pct } from '../lib/format.js';
import { big } from './retire.js';

export const meta = { title: 'Small savings schemes' };
const KEY = 'finzoid-smallsav';
const getS = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const putS = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...getS(), ...x })); } catch (e) { /* private mode */ } };

// Rates notified by the Finance Ministry on 31 December 2026 for 1 January to 31 March 2027. Rates are reset every quarter.
export const SCHEMES = {
  ppf: { n: 'Public Provident Fund (PPF)', r: 0.071, kind: 'yearly', yrs: 15, max: 150000, min: 500, tax: 'free', note: 'Interest is compounded once a year. A deposit made by 5 April earns interest for the whole year.' },
  ssy: { n: 'Sukanya Samriddhi Yojana (SSY)', r: 0.082, kind: 'ssy', yrs: 21, max: 150000, min: 250, tax: 'free', note: 'For a girl under 10. Deposits are made for 15 years; the account keeps earning until 21 years from opening.' },
  nsc: { n: 'National Savings Certificate (NSC)', r: 0.077, kind: 'lump', yrs: 5, tax: 'taxable80c', note: 'Interest is compounded once a year and paid at maturity.' },
  kvp: { n: 'Kisan Vikas Patra (KVP)', r: 0.075, kind: 'lump', yrs: 115 / 12, tax: 'taxable', note: 'The amount doubles in 115 months at this rate.' },
  scss: { n: 'Senior Citizens Savings Scheme (SCSS)', r: 0.082, kind: 'payout', per: 4, yrs: 5, max: 3000000, tax: 'taxable80c', note: 'For people aged 60 or more. Interest is paid every quarter; the deposit comes back after 5 years.' },
  mis: { n: 'Post Office Monthly Income Scheme (MIS)', r: 0.074, kind: 'payout', per: 12, yrs: 5, max: 900000, tax: 'taxable', note: 'Interest is paid every month; the deposit comes back after 5 years. The limit is Rs 15 lakh for a joint account.' },
};
const TAXTXT = { free: 'Interest and maturity tax-free; deposits count for section 80C in the old regime', taxable80c: 'Interest taxed at your slab; the deposit counts for section 80C in the old regime', taxable: 'Interest taxed at your slab' };

export function yearly(r, dep, depYears, yrs) {
  const rows = []; let B = 0, paid = 0;
  for (let y = 1; y <= Math.ceil(yrs); y++) { const d = y <= depYears ? dep : 0; paid += d; const int = (B + d) * r; B = B + d + int; rows.push({ y, d, int, B, paid }); }
  return rows;
}

export async function render(root) {
  const c = colors();
  const S = { k: 'ppf', amt: 150000, slab: 30, fd: 7, ...getS() };
  const out = h('div', {});
  const kSel = select({ label: 'Scheme', value: S.k, options: Object.entries(SCHEMES).map(([k, x]) => [k, x.n]), onChange: (v) => { S.k = v; const X = SCHEMES[v]; if (X.max && S.amt > X.max) S.amt = X.max; putS({ k: v, amt: S.amt }); root.innerHTML = ''; render(root); } });
  const X = SCHEMES[S.k];
  const amt = numInput({ label: X.kind === 'yearly' || X.kind === 'ssy' ? 'Deposit each year' : 'Amount invested', value: S.amt, suffix: 'Rs', step: 1000, onChange: (v) => { S.amt = Math.max(0, Math.min(X.max || 1e10, v || 0)); putS({ amt: S.amt }); paint(); } });
  const slab = select({ label: 'Your income tax slab', value: String(S.slab), options: [['0', 'No tax'], ['5', '5%'], ['10', '10%'], ['15', '15%'], ['20', '20%'], ['30', '30%']], onChange: (v) => { S.slab = +v; putS({ slab: S.slab }); paint(); } });
  const fd = numInput({ label: 'Bank FD rate to compare', value: S.fd, suffix: '% a year', step: 0.1, onChange: (v) => { S.fd = Math.max(0, v || 0); putS({ fd: S.fd }); paint(); } });
  const p1 = panel({ title: X.n, sub: `${pct(X.r, 1)} a year for January to March 2027. ${X.note}`, span: 12 });
  p1.body.append(h('div', { class: 'controls row', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 300px))' } }, kSel, amt, slab, fd));
  const o = h('div', {}); p1.body.append(o);
  const p2 = panel({ title: 'All schemes at today\'s rates', sub: 'Rates for January to March 2027, notified on 31 December 2026', span: 12, flush: true });
  p2.body.append(table({ columns: [{ key: 'n', label: 'Scheme' }, { key: 'r', label: 'Rate', num: true, fmt: (v) => pct(v, 1) }, { key: 't', label: 'Term' }, { key: 'l', label: 'Limit' }, { key: 'x', label: 'Tax' }],
    rows: Object.values(SCHEMES).map((x) => ({ n: x.n, r: x.r, t: x.kind === 'ssy' ? '21 years (deposits for 15)' : x.yrs === 115 / 12 ? '115 months' : `${x.yrs} years`, l: x.max ? `Up to ${big(x.max)}${x.kind === 'yearly' || x.kind === 'ssy' ? ' a year' : ''}` : 'No upper limit', x: TAXTXT[x.tax] })) }));
  root.append(h('div', { class: 'grid' }, p1.el, p2.el), out);

  function paint() {
    o.innerHTML = ''; out.innerHTML = '';
    const t = S.slab / 100 * 1.04, f = S.fd / 100;
    let R, paid, interest, maturity, afterTax, fdAfter, note = '';
    if (X.kind === 'yearly' || X.kind === 'ssy') {
      R = yearly(X.r, S.amt, X.kind === 'ssy' ? 15 : X.yrs, X.yrs);
      const last = R[R.length - 1]; paid = last.paid; maturity = last.B; interest = maturity - paid; afterTax = maturity;
      // an FD ladder with the same yearly deposits, interest taxed each year
      const F = yearly(f * (1 - t), S.amt, X.kind === 'ssy' ? 15 : X.yrs, X.yrs); fdAfter = F[F.length - 1].B;
    } else if (X.kind === 'lump') {
      paid = S.amt; maturity = S.amt * Math.pow(1 + X.r, X.yrs); interest = maturity - paid; afterTax = maturity - interest * t;
      fdAfter = S.amt * Math.pow(1 + f, X.yrs) - S.amt * (Math.pow(1 + f, X.yrs) - 1) * t;
      R = Array.from({ length: Math.ceil(X.yrs) }, (_, i) => { const y = Math.min(i + 1, X.yrs); return { y: i + 1, B: S.amt * Math.pow(1 + X.r, y) }; });
      note = 'Tax here is taken at maturity for simplicity; NSC and KVP interest is usually taxed as it accrues each year, which changes the timing, not the total.';
    } else {
      paid = S.amt; const each = S.amt * X.r / X.per; interest = each * X.per * X.yrs; maturity = S.amt; afterTax = S.amt + interest * (1 - t);
      fdAfter = S.amt + S.amt * f * X.yrs * (1 - t);
      R = Array.from({ length: X.yrs }, (_, i) => ({ y: i + 1, B: S.amt, int: each * X.per }));
      note = `Each ${X.per === 12 ? 'month' : 'quarter'} pays ${rs(each, 0)}. The interest is paid out, not reinvested; the FD comparison uses a payout FD in the same way.`;
    }
    const yrsTxt = X.yrs === 115 / 12 ? '115 months' : `${X.yrs} years`;
    o.append(kpis([
      { l: 'You put in', v: big(paid), d: X.kind === 'yearly' || X.kind === 'ssy' ? `${rs(S.amt)} a year for ${X.kind === 'ssy' ? 15 : X.yrs} years` : 'once' },
      { l: X.kind === 'payout' ? 'Interest paid out' : 'Interest earned', v: big(interest), d: `over ${yrsTxt}` },
      { l: X.kind === 'payout' ? 'Deposit returned' : 'Maturity value', v: big(maturity), d: X.tax === 'free' ? 'tax-free' : 'before tax' },
      { l: afterTax >= fdAfter ? 'More than a bank FD, after tax' : 'Less than a bank FD, after tax', v: big(Math.abs(afterTax - fdAfter)), d: `FD at ${pct(f, 1)} gives ${big(fdAfter)} after tax`, tone: afterTax > fdAfter ? 'pos' : afterTax < fdAfter ? 'neg' : '' },
    ]));
    const cb = chartBox(); o.append(cb);
    draw(cb, [bars(R.map((x) => x.y), R.map((x) => x.B), X.kind === 'payout' ? 'Deposit' : 'Balance at year end', c.accent)], { xaxis: { title: { text: 'Year' }, dtick: 1 }, yaxis: { title: { text: 'Rs' } }, showlegend: false });
    if (note) o.append(h('p', { class: 'faint' }, note));
    out.append(read(
      '<b>How this is worked out.</b> The calculator keeps today\'s rate for the whole term. The government resets small savings rates every quarter, linked to government bond yields of similar terms, so the real result for PPF and SSY will differ; NSC, KVP, SCSS and MIS lock the rate on the day you invest.',
      `<b>The FD comparison.</b> The FD earns the rate you enter, compounded once a year, with its interest taxed each year at your slab plus 4% cess. PPF and SSY are tax-free, so at a 30% slab a 7.1% PPF matches an FD paying about ${pct(0.071 / (1 - 0.312), 1)} before tax.`,
      '<b>Limits.</b> Lock-ins, partial withdrawals, loans against PPF and the section 80C deduction are left out. This is a planning aid, not advice.'));
  }
  paint();
}
