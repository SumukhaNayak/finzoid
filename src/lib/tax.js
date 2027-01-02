// Indian income tax for resident individuals, FY 2026-27 (tax year 2026-27 under the Income Tax Act 2025; Budget 2026
// kept the FY 2025-26 rates), and capital gains on listed shares and equity funds from a broker's tradebook.
// Pure functions, no page code, so they can be checked on their own.

// ---------------------------------------------------------------- slab tax, both regimes
export const NEW_SLABS = [[400000, 0], [800000, 0.05], [1200000, 0.10], [1600000, 0.15], [2000000, 0.20], [2400000, 0.25], [Infinity, 0.30]];
export function oldSlabs(age) {
  const b = age === '80+' ? 500000 : age === '60-80' ? 300000 : 250000;
  return [[b, 0], [Math.max(b, 500000), 0.05], [1000000, 0.20], [Infinity, 0.30]];
}
export function slabTax(x, slabs) {
  let t = 0, lo = 0;
  for (const [hi, r] of slabs) { if (x > lo) t += (Math.min(x, hi) - lo) * r; lo = hi; }
  return t;
}
const basicOf = (regime, age) => (regime === 'new' ? 400000 : oldSlabs(age)[0][0]);

// HRA exemption (old regime): the least of HRA received, rent paid less 10% of basic pay, and 50% (metro) or 40% of basic pay.
export function hraExempt({ hra = 0, rent = 0, basic = 0, metro = false }) {
  return Math.max(0, Math.min(hra, rent - 0.1 * basic, (metro ? 0.5 : 0.4) * basic));
}

// I: { age, salary, basic, hra, rent, metro, profTax, other, savInt, stcg (equity, 20%), ltcg (equity, 12.5% above 1.25 lakh),
//      stcgSlab (other short-term gains at slab rates), ltcgOther (other long-term gains at 12.5%), c80 (80C), d80 (80D),
//      nps1b (own NPS, 80CCD(1B)), empNps (employer's NPS, 80CCD(2)), homeInt (interest on a self-occupied home loan), e80 (80E) }
export function incomeTax(I, regime) {
  const isNew = regime === 'new', age = I.age || '<60';
  const stdDed = I.salary > 0 ? Math.min(I.salary, isNew ? 75000 : 50000) : 0;
  const hra = isNew ? 0 : hraExempt(I);
  const prof = isNew ? 0 : Math.min(I.profTax || 0, 2500);
  const salaryNet = Math.max(0, (I.salary || 0) - stdDed - hra - prof);
  const house = isNew ? 0 : -Math.min(I.homeInt || 0, 200000); // loss from a self-occupied house, set off against other income
  const gross = Math.max(0, salaryNet + house + (I.other || 0) + (I.savInt || 0) + (I.stcgSlab || 0));
  // deductions (Chapter VI-A); they reduce only income taxed at slab rates, never the equity gains
  const empCap = (isNew ? 0.14 : 0.10) * (I.basic || 0);
  const ded = {};
  ded.empNps = Math.min(I.empNps || 0, empCap);
  if (!isNew) {
    ded.c80 = Math.min(I.c80 || 0, 150000);
    ded.nps1b = Math.min(I.nps1b || 0, 50000);
    ded.d80 = Math.min(I.d80 || 0, 100000);
    ded.e80 = I.e80 || 0;
    ded.tta = Math.min(I.savInt || 0, age === '<60' ? 10000 : 50000);
  }
  const dedTotal = Math.min(gross, Object.values(ded).reduce((a, x) => a + x, 0));
  const normal = Math.max(0, gross - dedTotal);
  // unused basic exemption can absorb equity gains (residents only)
  let gap = Math.max(0, basicOf(regime, age) - normal);
  const take = (x) => { const u = Math.min(gap, Math.max(0, x)); gap -= u; return x - u; };
  const stcg = take(I.stcg || 0);
  const ltcgTaxable = take(Math.max(0, (I.ltcg || 0) - 125000));
  const ltcgO = take(I.ltcgOther || 0);
  const total = normal + Math.max(0, I.stcg || 0) + Math.max(0, I.ltcg || 0) + Math.max(0, I.ltcgOther || 0);
  let tNormal = slabTax(normal, isNew ? NEW_SLABS : oldSlabs(age));
  const tStcg = Math.max(0, stcg) * 0.20, tLtcg = ltcgTaxable * 0.125 + Math.max(0, ltcgO) * 0.125;
  // rebate: new regime up to Rs 60,000 when total income is at most Rs 12 lakh, only against slab-rate tax, with
  // marginal relief just above 12 lakh; old regime up to Rs 12,500 at most Rs 5 lakh, usable against 20% STCG but not LTCG
  let rebate = 0, relief = 0;
  if (isNew) {
    if (total <= 1200000) rebate = Math.min(tNormal, 60000);
    else { const over = total - 1200000; if (tNormal > over && normal === total) { relief = tNormal - over; } }
  } else if (total <= 500000) rebate = Math.min(tNormal + tStcg, 12500);
  const afterRebNormal = Math.max(0, tNormal - relief - Math.min(rebate, tNormal));
  const afterRebStcg = Math.max(0, tStcg - Math.max(0, rebate - tNormal));
  const special = afterRebStcg + tLtcg;
  // surcharge: 10% above 50 lakh, 15% above 1 crore, 25% above 2 crore (37% above 5 crore, old regime only);
  // at most 15% on the equity gains; marginal relief at each step
  const sRate = (x) => (x > 50000000 ? (isNew ? 0.25 : 0.37) : x > 20000000 ? 0.25 : x > 10000000 ? 0.15 : x > 5000000 ? 0.10 : 0);
  const sur = (x, tn, ts) => tn * sRate(x) + ts * Math.min(sRate(x), 0.15);
  let surcharge = sur(total, afterRebNormal, special), surRelief = 0;
  for (const L of [50000000, 20000000, 10000000, 5000000]) {
    if (total <= L) continue;
    if (sRate(total) > sRate(L)) {
      // tax with surcharge at exactly the threshold, taking the extra income off the slab-rate part
      const tnL = slabTax(Math.max(0, normal - (total - L)), isNew ? NEW_SLABS : oldSlabs(age));
      const atL = tnL + special + sur(L, tnL, special);
      const now = afterRebNormal + special + surcharge;
      if (now > atL + (total - L)) surRelief = now - (atL + (total - L));
    }
    break;
  }
  surcharge = Math.max(0, surcharge - surRelief);
  const beforeCess = afterRebNormal + special + surcharge;
  const cess = 0.04 * beforeCess;
  return { regime, stdDed, hra, prof, house, gross, ded, dedTotal, normal, total, tNormal, tStcg, tLtcg, rebate, relief, surcharge, cess, tax: beforeCess + cess, stcg, ltcgTaxable, exemptLtcg: Math.min(Math.max(0, I.ltcg || 0), 125000) };
}
// Extra old-regime deductions at which both regimes give the same tax (null if the old regime can never win or always wins).
export function breakEven(I) {
  const n = incomeTax(I, 'new').tax, o = (extra) => incomeTax({ ...I, e80: (I.e80 || 0) + extra }, 'old').tax;
  if (o(0) <= n) return { now: 'old', extra: 0 };
  let lo = 0, hi = 5e7; if (o(hi) > n) return { now: 'new', extra: null };
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (o(m) > n) lo = m; else hi = m; }
  return { now: 'new', extra: hi };
}

// ---------------------------------------------------------------- tradebook
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function parseDate(s) {
  s = String(s || '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) return iso(yr(+m[3]), +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3})[A-Za-z]*[-\s/,]*(\d{2,4})/))) return MON[m[2].toLowerCase()] ? iso(yr(+m[3]), MON[m[2].toLowerCase()], +m[1]) : null;
  if ((m = s.match(/^([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})/))) return MON[m[1].toLowerCase()] ? iso(+m[3], MON[m[1].toLowerCase()], +m[2]) : null;
  return null;
}
const yr = (y) => (y < 100 ? 2000 + y : y);
const iso = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);
const num = (s) => { const v = parseFloat(String(s ?? '').replace(/[₹,\s]|rs\.?/gi, '')); return Number.isFinite(v) ? v : null; };
const TCOL = {
  date: (h) => /^(trade ?date|date|order ?date|transaction ?date|execution ?date|trade ?time|order ?execution ?time|date ?time)$/.test(h),
  sym: (h) => /^(symbol|trading ?symbol|tradingsymbol|scrip|scrip ?(code|name|symbol)|stock|stock ?(name|symbol|code)|instrument|ticker|security|security ?name|company|company ?name|name)$/.test(h),
  isin: (h) => /\bisin\b/.test(h),
  side: (h) => /^(trade ?type|type|buy ?\/ ?sell|buy ?or ?sell|side|transaction ?type|action|b\/s|txn ?type|order ?type)$/.test(h),
  qty: (h) => /^(quantity|qty\.?|shares|no\.? ?of ?shares|units|traded ?qty|trade ?qty)$/.test(h),
  price: (h) => /^(price|rate|trade ?price|avg\.? ?price|average ?price|traded ?price|execution ?price|net ?rate|market ?rate)$/.test(h),
  seg: (h) => /^(segment|exchange ?segment|product|series)$/.test(h),
};
// rows: [{ date, sym, isin, side: 'buy' | 'sell', q, p }], plus what was skipped and why
export function parseTrades(rows) {
  let hi = -1, c = null;
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const hs = rows[i].map((x) => String(x).toLowerCase().replace(/[*:]/g, '').replace(/[_]/g, ' ').replace(/\s+/g, ' ').trim());
    const f = (k) => hs.findIndex((x) => TCOL[k](x));
    const cc = { date: f('date'), sym: f('sym'), isin: f('isin'), side: f('side'), qty: f('qty'), price: f('price'), seg: f('seg') };
    if (cc.date >= 0 && (cc.sym >= 0 || cc.isin >= 0) && cc.side >= 0 && cc.qty >= 0 && cc.price >= 0) { hi = i; c = cc; break; }
  }
  if (hi < 0) throw new Error('Could not find the columns. A tradebook needs a date, a symbol or ISIN, buy or sell, quantity and price.');
  const out = [], skipped = { fo: 0, bad: 0 };
  for (const r of rows.slice(hi + 1)) {
    const sym = c.sym >= 0 ? String(r[c.sym] || '').toUpperCase().replace(/^(NSE|BSE)\s*[:-]\s*/, '').replace(/[-.](EQ|BE|NS|BO|BZ|SM)$/i, '').replace(/\s+/g, '') : '';
    const seg = c.seg >= 0 ? String(r[c.seg] || '').toUpperCase() : '';
    if (/\b(FO|NFO|F&O|FUT|OPT|CDS|MCX|COM)\b/.test(seg) || /\d{2}[A-Z]{3}(\d+)?(CE|PE|FUT)$/.test(sym)) { skipped.fo++; continue; }
    const date = parseDate(r[c.date]), sideRaw = String(r[c.side] || '').toLowerCase(), q = Math.abs(num(r[c.qty]) ?? NaN), p = num(r[c.price]);
    const side = /^(b|buy|purchase|bought)/.test(sideRaw) ? 'buy' : /^(s|sell|sale|sold)/.test(sideRaw) ? 'sell' : null;
    if (!date || !side || !(q > 0) || !(p > 0) || !(sym || c.isin >= 0)) { skipped.bad++; continue; }
    out.push({ date, sym, isin: c.isin >= 0 ? String(r[c.isin] || '').toUpperCase() : '', side, q, p });
  }
  return { trades: out, skipped };
}

// ---------------------------------------------------------------- matching and capital gains
export const fyOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 4 ? `${y}-${String((y + 1) % 100).padStart(2, '0')}` : `${y - 1}-${String(y % 100).padStart(2, '0')}`; };
const addYear = (d) => `${+d.slice(0, 4) + 1}${d.slice(4)}`;
// listed shares and equity funds: long term when held for more than 12 months
export const isLong = (buy, sell) => sell > addYear(buy);
// rates by sale date: the Finance (No. 2) Act 2024 raised them for sales from 23 July 2024
export const rateOf = (term, sell) => (sell < '2024-07-23' ? (term === 'LT' ? 0.10 : 0.15) : term === 'LT' ? 0.125 : 0.20);
export const exemptionOf = (fy) => (fy >= '2024-25' ? 125000 : 100000);

// fmv(sym) -> highest price on 31 Jan 2018 (for grandfathering), or null
export function match(trades, fmv = () => null) {
  const bySym = new Map();
  for (const t of trades) { const k = t.sym || t.isin; if (!bySym.has(k)) bySym.set(k, []); bySym.get(k).push(t); }
  const realised = [], intraday = [], open = [], short = [];
  for (const [sym, list] of bySym) {
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const lots = [];
    const days = [...new Set(list.map((t) => t.date))];
    for (const d of days) {
      const today = list.filter((t) => t.date === d);
      const bq = today.filter((t) => t.side === 'buy').reduce((a, t) => a + t.q, 0), sq = today.filter((t) => t.side === 'sell').reduce((a, t) => a + t.q, 0);
      const bv = today.filter((t) => t.side === 'buy').reduce((a, t) => a + t.q * t.p, 0), sv = today.filter((t) => t.side === 'sell').reduce((a, t) => a + t.q * t.p, 0);
      const iq = Math.min(bq, sq);
      // a buy and a sell of the same share on the same day is an intraday (speculative) trade
      if (iq > 0) intraday.push({ sym, date: d, q: iq, buy: bv / bq, sell: sv / sq, pnl: iq * (sv / sq - bv / bq) });
      if (bq > iq) lots.push({ date: d, q: bq - iq, p: bv / bq, isin: today[0].isin });
      let left = sq - iq; const sp = sq ? sv / sq : 0;
      while (left > 1e-9 && lots.length) {
        const L = lots[0], q = Math.min(L.q, left);
        const term = isLong(L.date, d) ? 'LT' : 'ST';
        const f = term === 'LT' && L.date < '2018-02-01' ? fmv(sym) : null;
        const cost = f != null ? Math.max(L.p, Math.min(f, sp)) : L.p;
        realised.push({ sym, isin: L.isin, buyDate: L.date, sellDate: d, q, buy: L.p, sell: sp, fmv: f, cost, gain: q * (sp - cost), term, rate: rateOf(term, d), fy: fyOf(d), days: Math.round((Date.parse(d) - Date.parse(L.date)) / 864e5) });
        L.q -= q; left -= q; if (L.q <= 1e-9) lots.shift();
      }
      if (left > 1e-9) short.push({ sym, date: d, q: left, p: sp });
    }
    for (const L of lots) open.push({ sym, isin: L.isin, date: L.date, q: L.q, p: L.p });
  }
  return { realised, intraday, open, short };
}

// Tax on one financial year's gains: short-term losses are set off against short-term and then long-term gains,
// long-term losses only against long-term gains, each against the highest rate first; the exemption goes to the
// long-term gains at the highest rate first. Surcharge is not included.
export function fyTax(realised, fy) {
  const rows = realised.filter((r) => r.fy === fy);
  const bucket = new Map();
  for (const r of rows) { const k = r.term + '@' + r.rate; bucket.set(k, (bucket.get(k) || 0) + r.gain); }
  const B = [...bucket].map(([k, amt]) => ({ term: k.split('@')[0], rate: +k.split('@')[1], amt })).sort((a, b) => b.rate - a.rate);
  const apply = (loss, targets) => { for (const t of targets) { if (loss <= 0) break; if (t.amt <= 0) continue; const u = Math.min(loss, t.amt); t.amt -= u; loss -= u; } return loss; };
  let stLoss = -B.filter((b) => b.term === 'ST' && b.amt < 0).reduce((a, b) => a + b.amt, 0);
  let ltLoss = -B.filter((b) => b.term === 'LT' && b.amt < 0).reduce((a, b) => a + b.amt, 0);
  B.forEach((b) => { if (b.amt < 0) b.amt = 0; });
  stLoss = apply(stLoss, B.filter((b) => b.term === 'ST'));
  stLoss = apply(stLoss, B.filter((b) => b.term === 'LT'));
  ltLoss = apply(ltLoss, B.filter((b) => b.term === 'LT'));
  let ex = exemptionOf(fy); const exTotal = ex;
  for (const b of B.filter((x) => x.term === 'LT')) { const u = Math.min(ex, b.amt); b.amt -= u; ex -= u; }
  const tax = B.reduce((a, b) => a + b.amt * b.rate, 0);
  const sum = (t) => rows.filter((r) => r.term === t).reduce((a, r) => a + r.gain, 0);
  return { fy, st: sum('ST'), lt: sum('LT'), exemptionUsed: exTotal - ex, exemptionLeft: ex, taxableSt: B.filter((b) => b.term === 'ST').reduce((a, b) => a + b.amt, 0), taxableLt: B.filter((b) => b.term === 'LT').reduce((a, b) => a + b.amt, 0), tax, cess: tax * 0.04, total: tax * 1.04, carryST: stLoss, carryLT: ltLoss, n: rows.length };
}

// Costs of selling and buying back listed shares for delivery in India (brokerage taken as zero, as at discount brokers).
export function roundTripCost(value) {
  const side = (buy) => 0.001 * value + (buy ? 0.00015 * value : 15.34) + 0.0000297 * value * 1.18 + 0.000001 * value * 1.18;
  return side(false) + side(true);
}

// Harvesting ideas for the financial year `fy` from open lots at today's prices px(sym).
export function harvest(res, fy, today, px, fmv = () => null) {
  const base = fyTax(res.realised, fy);
  const lots = res.open.map((L) => {
    const p = px(L.sym); if (!(p > 0)) return null;
    const term = isLong(L.date, today) ? 'LT' : 'ST';
    const f = term === 'LT' && L.date < '2018-02-01' ? fmv(L.sym) : null;
    const cost = f != null ? Math.max(L.p, Math.min(f, p)) : L.p;
    return { ...L, price: p, term, cost, gain: L.q * (p - cost), value: L.q * p, fmv: f };
  }).filter(Boolean);
  const taxWith = (extra) => fyTax([...res.realised, ...extra.map((x) => ({ fy, term: x.term, rate: rateOf(x.term, today), gain: x.gain }))], fy).total;
  // losses that lower this year's tax
  const losses = lots.filter((x) => x.gain < 0).map((x) => ({ ...x, saves: base.total - taxWith([x]), cost2: roundTripCost(x.value) })).sort((a, b) => b.saves - a.saves);
  const allLoss = losses.length ? base.total - taxWith(losses) : 0;
  // long-term gains that fit in the unused exemption: sell and buy back to raise the cost without tax
  let room = base.exemptionLeft; const gains = [];
  for (const x of lots.filter((y) => y.term === 'LT' && y.gain > 0).sort((a, b) => b.gain / b.q - a.gain / a.q)) {
    if (room <= 100) break;
    const per = x.gain / x.q, q = Math.min(x.q, Math.floor(room / per));
    if (q < 1) continue;
    gains.push({ ...x, qSell: q, book: q * per, later: q * per * 0.125 * 1.04, cost2: roundTripCost(q * x.price) });
    room -= q * per;
  }
  return { base, lots, losses, allLoss, gains, roomLeft: room };
}
