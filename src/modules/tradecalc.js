// Calculators → Trade charges and position size. Engine in lib/charges.js.
import { h, panel, kpis, table, read, select, numInput } from '../lib/ui.js';
import { rs, pct } from '../lib/format.js';
import { RATES, roundTrip, sizeFor } from '../lib/charges.js';

export const meta = { title: 'Trade charges and position size' };
const KEY = 'finzoid-tradecalc';
const getS = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const putS = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...getS(), ...x })); } catch (e) { /* private mode */ } };
const D = { seg: 'delivery', q: 100, pb: 1000, ps: 1050, bk: 'zero', bpct: 0.03, bcap: 20, bflat: 20, cap: 500000, risk: 1, entry: 1000, stop: 970, lot: 1 };
// the usual brokerage plans of Indian discount brokers, and a custom one
const PLANS = [['zero', 'No brokerage'], ['pctcap', '0.03% or Rs 20, lower one'], ['flat', 'Flat Rs per order'], ['pct', 'Percent of value']];
const r2 = (v) => rs(v, 2);

export async function render(root) {
  const S = { ...D, ...getS() };
  const out = h('div', {});
  const ctl = (k, label, suffix, step) => numInput({ label, value: S[k], suffix, step: step || 'any', onChange: (v) => { S[k] = Number.isFinite(v) ? Math.max(0, v) : D[k]; putS({ [k]: S[k] }); paint(); } });
  const segSel = select({ label: 'What you trade', value: S.seg, options: Object.entries(RATES).map(([k, r]) => [k, r.label]), onChange: (v) => { S.seg = v; if (v === 'delivery' && S.bk !== 'zero' && S.bk !== 'pct') S.bk = 'zero'; if (v !== 'delivery' && S.bk === 'zero') S.bk = v === 'options' ? 'flat' : 'pctcap'; putS({ seg: S.seg, bk: S.bk }); root.innerHTML = ''; render(root); } });
  const bkSel = select({ label: 'Brokerage plan', value: S.bk, options: PLANS, onChange: (v) => { S.bk = v; putS({ bk: v }); root.innerHTML = ''; render(root); } });
  const bkIn = S.bk === 'pctcap' ? [ctl('bpct', 'Brokerage', '% of value', 0.01), ctl('bcap', 'Up to', 'Rs an order', 1)] : S.bk === 'flat' ? [ctl('bflat', 'Brokerage', 'Rs an order', 1)] : S.bk === 'pct' ? [ctl('bpct', 'Brokerage', '% of value', 0.01)] : [];
  const grid = (...els) => h('div', { class: 'controls row', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 260px))' } }, ...els);
  const opt = S.seg === 'options';
  const p1 = panel({ title: 'One trade, bought and sold', sub: 'All charges on an NSE trade, the profit after them and the price you need to break even', span: 12 });
  p1.body.append(grid(segSel, bkSel, ...bkIn), grid(ctl('q', 'Quantity', opt ? 'units (lots × lot size)' : 'shares', 1), ctl('pb', opt ? 'Buy premium' : 'Buy price', 'Rs', 0.05), ctl('ps', opt ? 'Sell premium' : 'Sell price', 'Rs', 0.05)));
  const p2 = panel({ title: 'How many shares or lots to buy', sub: 'Risk a fixed share of your capital between the entry price and your stop-loss', span: 12 });
  p2.body.append(grid(ctl('cap', 'Trading capital', 'Rs', 1000), ctl('risk', 'Risk on this trade', '% of capital', 0.25), ctl('entry', 'Entry price', 'Rs', 0.05), ctl('stop', 'Stop-loss price', 'Rs', 0.05), ctl('lot', 'Lot size', S.seg === 'futures' || opt ? 'units (NIFTY: 65)' : '1 for shares', 1)));
  const o1 = h('div', {}), o2 = h('div', {});
  p1.body.append(o1); p2.body.append(o2);
  root.append(h('div', { class: 'grid' }, p1.el, p2.el), out);
  function plan() { return S.bk === 'zero' ? null : S.bk === 'flat' ? { flat: S.bflat } : S.bk === 'pctcap' ? { pct: S.bpct / 100, cap: S.bcap } : { pct: S.bpct / 100 }; }
  function paint() {
    const b = plan();
    o1.innerHTML = ''; o2.innerHTML = ''; out.innerHTML = '';
    if (S.q > 0 && S.pb > 0 && S.ps > 0) {
      const R = roundTrip(S.seg, S.q, S.pb, S.ps, b);
      o1.append(kpis([
        { l: 'Profit before charges', v: r2(R.gross), tone: R.gross > 0 ? 'pos' : R.gross < 0 ? 'neg' : '' },
        { l: 'All charges, buy and sell', v: r2(R.total), d: `${pct(R.total / (S.pb * S.q), 3)} of the buy value` },
        { l: 'Profit after charges', v: r2(R.net), d: R.gross ? `charges took ${pct(R.total / Math.abs(R.gross), 1)} of the gross` : '', tone: R.net > 0 ? 'pos' : R.net < 0 ? 'neg' : '' },
        { l: 'Breakeven sell price', v: rs(R.be, 2), d: `the price must rise ${pct(R.beMove, 3)} to cover charges` },
      ]), table({ columns: [{ key: 'k', label: 'Charge' }, { key: 'v', label: 'Amount', num: true, fmt: (v) => r2(v) }, { key: 'w', label: 'How it is worked out' }],
        rows: Object.entries(R.parts).map(([k, v]) => ({ k, v, w: how(k, S.seg) })) }));
    }
    const Z = sizeFor({ capital: S.cap, riskPct: S.risk / 100, entry: S.entry, stop: S.stop, lot: Math.max(1, Math.round(S.lot)), seg: S.seg, b });
    if (!Z) { o2.append(h('p', { class: 'faint' }, 'Enter an entry price and a stop-loss price that differ.')); }
    else {
      const unit = S.lot > 1 ? 'lots' : 'shares';
      o2.append(kpis([
        { l: S.lot > 1 ? 'Lots to trade' : 'Shares to buy', v: S.lot > 1 ? String(Z.lots) : String(Z.q), d: S.lot > 1 ? `${Z.q} units` : `${pct(Z.perShare / S.entry, 2)} from entry to stop` },
        { l: 'Money in the trade', v: rs(Z.value, 0), d: `${pct(Z.shareOfCapital, 1)} of capital` },
        { l: 'Most you lose if the stop is hit', v: rs(Z.lossAtStop, 0), d: `budget ${rs(Z.risk, 0)}, charges included` },
      ]));
      if (Z.q === 0) o2.append(h('p', {}, `Even one ${S.lot > 1 ? 'lot' : 'share'} risks more than your budget: one ${S.lot > 1 ? 'lot' : 'share'} loses about ${rs(Z.perShare * Math.max(1, S.lot), 0)} at the stop, against ${rs(Z.risk, 0)} allowed. Use a closer stop, a larger risk share, or a smaller contract.`));
      if (S.seg === 'delivery' || S.seg === 'intraday') if (Z.shareOfCapital > 1) o2.append(h('p', {}, `This needs ${pct(Z.shareOfCapital, 0)} of your capital, which is more than you have. With a stop this close, the size is limited by cash, not by risk: at most ${Math.floor(S.cap / S.entry)} ${unit}.`));
      if (S.seg === 'futures' || opt) o2.append(h('p', { class: 'faint' }, 'Futures and option selling need margin set by the exchange, usually far more than the loss at the stop. This calculator does not work out margin.'));
    }
    out.append(read(
      '<b>Why size by risk.</b> A fixed share of capital lost at the stop, often 1% or 2%, keeps one bad trade from doing much damage: ten losing trades in a row at 1% cost about 9.6% of the capital, because each loss is taken on what is left. The stop has to be decided before the trade for this to work.',
      '<b>Rates used.</b> STT on shares is 0.1% on both sides for delivery and 0.025% on the sell side for intraday. Since 1 April 2026 it is 0.05% on the sell side for futures and 0.15% of the premium on the sell side for options (and 0.15% of the intrinsic value on options bought and exercised, which is left out here). NSE fees: 0.00307% on shares, 0.00183% on futures, 0.03553% on option premium. Stamp duty on the buy side: 0.015% delivery, 0.003% intraday and options, 0.002% futures. SEBI fee Rs 10 a crore. GST 18% on brokerage, exchange and SEBI fees. DP charge Rs 15.34 per stock sold from the demat account (a Zerodha figure; other brokers differ). Rates are from broker charge pages in January 2027 and can change.',
      '<b>Limits.</b> Income tax on the profit is not included. For that, see the Tax page.'));
  }
  paint();
}

function how(k, seg) {
  const R = RATES[seg];
  const p = (x) => (x * 100).toFixed(5).replace(/0+$/, '').replace(/\.$/, '') + '%';
  switch (k) {
    case 'Brokerage': return 'Your broker\'s fee on each side, from the plan above';
    case 'STT': return R.stt[0] ? `${p(R.stt[0])} on buy and sell` : `${p(R.stt[1])} on the sell side`;
    case 'Exchange fee': return `NSE, ${p(R.exch)} of value on each side`;
    case 'SEBI fee': return 'Rs 10 a crore on each side';
    case 'GST': return '18% of brokerage, exchange fee and SEBI fee';
    case 'Stamp duty': return `${p(R.stamp)} on the buy side`;
    case 'DP charge': return seg === 'delivery' ? 'Rs 15.34 each time a stock is sold from demat' : 'Only on delivery sells';
    default: return '';
  }
}
