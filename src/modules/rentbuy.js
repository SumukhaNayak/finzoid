// Calculators → Rent or buy. Engine in lib/rentbuy.js.
import { h, panel, kpis, table, read, chartBox, numInput, select } from '../lib/ui.js';
import { draw, colors, line } from '../lib/chart.js';
import { rs, pct } from '../lib/format.js';
import { rentBuy } from '../lib/rentbuy.js';
import { big } from './retire.js';

export const meta = { title: 'Rent or buy a home' };
const KEY = 'finzoid-rentbuy';
const getS = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const putS = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...getS(), ...x })); } catch (e) { /* private mode */ } };
// an example flat; every number is meant to be replaced with the user's own
const D = { P: 10000000, down: 20, costs: 7, rate: 8.5, yrs: 20, rent: 30000, rg: 5, hg: 6, r: 11, maint: 0.5, sell: 1, N: 20, slab: 0, taxInv: 1 };

export async function render(root) {
  const c = colors();
  const S = { ...D, ...getS() };
  const out = h('div', { class: 'grid' });
  const f = (k, label, suffix, step, lo = 0, hi = 1e12) => numInput({ label, value: S[k], suffix, step, onChange: (v) => { S[k] = Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : D[k])); putS({ [k]: S[k] }); paint(); } });
  const grp = (t, ...els) => h('div', {}, h('div', { class: 'faint sl-sub' }, t), h('div', { class: 'controls row', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 260px))' } }, ...els));
  const slab = select({ label: 'Home loan interest deduction', value: String(S.slab), options: [['0', 'None (new tax regime)'], ['0.2', 'Old regime, 20% slab'], ['0.3', 'Old regime, 30% slab']], onChange: (v) => { S.slab = +v; putS({ slab: S.slab }); paint(); } });
  const tax = select({ label: 'Tax on gains when selling', value: String(S.taxInv), options: [['1', 'Include (12.5% long-term)'], ['0', 'Leave out']], onChange: (v) => { S.taxInv = +v; putS({ taxInv: S.taxInv }); paint(); } });
  const p0 = panel({ title: 'Your numbers', sub: 'The starting values describe an example flat. Replace them with yours.', span: 12 });
  p0.body.append(
    grp('The home', f('P', 'Price', 'Rs', 100000, 100000), f('down', 'Down payment', '% of price', 1, 0, 100), f('costs', 'Stamp duty and registration', '% of price', 0.5, 0, 20), f('maint', 'Upkeep and property tax', '% a year', 0.1, 0, 5), f('hg', 'Price rises by', '% a year', 0.5, -10, 20), f('sell', 'Cost to sell', '% of value', 0.5, 0, 10)),
    grp('The loan', f('rate', 'Interest rate', '% a year', 0.05, 0, 20), f('yrs', 'Term', 'years', 1, 1, 30), slab),
    grp('Renting and investing', f('rent', 'Rent for the same home', 'Rs a month', 1000, 0), f('rg', 'Rent rises by', '% a year', 0.5, 0, 20), f('r', 'Return on investments', '% a year', 0.5, 0, 25), f('N', 'Compare after', 'years', 1, 2, 40), tax));
  root.append(h('div', { class: 'grid' }, p0.el), out);

  function X(over = {}) { const s = { ...S, ...over }; return { P: s.P, down: s.down / 100, costs: s.costs / 100, rate: s.rate / 100, yrs: s.yrs, rent: s.rent, rg: s.rg / 100, hg: s.hg / 100, r: s.r / 100, maint: s.maint / 100, sell: s.sell / 100, N: s.N, slab: s.slab, taxInv: !!s.taxInv }; }
  function paint() {
    out.innerHTML = '';
    const R = rentBuy(X()), e = R.end, diff = e.buyNW - e.rentNW;
    out.append(h('div', { class: 's12' }, kpis([
      { l: `Wealth after ${S.N} years if you buy`, v: big(e.buyNW), d: `home ${big(e.house * (1 - S.sell / 100))} after selling costs${S.taxInv ? ', before tax on its gain' : ''}${e.bal > 1 ? `, loan left ${big(e.bal)}` : ''}${e.inv > 1 ? `, investments ${big(e.inv)}` : ''}` },
      { l: `Wealth after ${S.N} years if you rent`, v: big(e.rentNW), d: 'all of it in investments' },
      { l: diff >= 0 ? 'Buying comes out ahead by' : 'Renting comes out ahead by', v: big(Math.abs(diff)), d: R.breakeven ? `buying draws level in year ${R.breakeven}` : `buying does not draw level within ${S.N} years`, tone: diff >= 0 ? 'pos' : 'neg' },
      { l: 'EMI', v: rs(R.E), d: `on a loan of ${big(R.L)}; rent is ${pct(S.rent * 12 / S.P, 1)} of the price a year` },
    ])));
    const p1 = panel({ title: 'Wealth year by year', sub: 'After selling costs and, if chosen, tax on gains', span: 12 }), c1 = chartBox('tall'); p1.body.append(c1);
    // which of the two uncertain growth rates decides the answer
    const HG = [S.hg - 3, S.hg - 1.5, S.hg, S.hg + 1.5, S.hg + 3], RR = [S.r - 3, S.r - 1.5, S.r, S.r + 1.5, S.r + 3];
    const grid = HG.map((hg) => ({ hg, ...Object.fromEntries(RR.map((r, j) => { const z = rentBuy(X({ hg, r })).end; return ['c' + j, z.buyNW - z.rentNW]; })) }));
    const p2 = panel({ title: 'How much buying wins or loses by', sub: `After ${S.N} years, for other home price rises (rows) and investment returns (columns). Positive means buying ends richer.`, span: 12, flush: true });
    p2.body.append(table({ columns: [{ key: 'hg', label: 'Home price rise', fmt: (v) => v.toFixed(1) + '% a year' }, ...RR.map((r, j) => ({ key: 'c' + j, label: `Return ${r.toFixed(1)}%`, num: true, fmt: (v) => h('span', { class: v >= 0 ? 'pos' : 'neg' }, (v >= 0 ? '+' : '−') + big(Math.abs(v))) }))], rows: grid }));
    out.append(p1.el, p2.el, h('div', { class: 's12' }, read(
      '<b>How the comparison works.</b> Both people spend the same money on housing each month. The buyer pays the down payment, stamp duty and registration, then the EMI and upkeep. The renter invests what the buyer put down on day one, and each month invests whatever the buyer spends above the rent. Once rent rises above the EMI and upkeep, or the loan is paid off, the buyer invests the difference instead. At the end, the buyer\'s wealth is the home\'s value after selling costs, less any loan left, plus any investments.',
      `<b>What decides it.</b> In India rent is often 2% to 4% of the home\'s price a year, well below the loan rate, so the buyer spends far more each month at the start. Buying wins when home prices rise fast compared with what the renter earns on the money saved. The table shows how quickly the answer changes with those two rates, which no one knows in advance.`,
      '<b>Left out.</b> The security and freedom of owning, the cost and trouble of moving between rented homes, the principal deduction under section 80C, and any rise in the loan rate. Tax on gains is 12.5% on long-term gains (investments above Rs 1.25 lakh), with 4% cess. This is a planning aid, not advice.')));
    const ys = R.years.map((x) => x.y);
    draw(c1, [line([0, ...ys], [S.P * (1 - S.sell / 100) - R.L, ...R.years.map((x) => x.buyNW)], 'Buy', c.accent), line([0, ...ys], [S.P * (S.down + S.costs) / 100, ...R.years.map((x) => x.rentNW)], 'Rent and invest', c.c[0])],
      { xaxis: { title: { text: 'Years from now' } }, yaxis: { title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.18 } });
  }
  paint();
}
