// Charges on one Indian trade (NSE), as published on broker charge pages in January 2027.
// STT on futures and options changed on 1 April 2026 (futures 0.05% on the sell side, options 0.15% of premium on the sell side).
// value = price x quantity (for options, premium x quantity).
export const RATES = {
  delivery: { stt: [0.001, 0.001], stamp: 0.00015, exch: 0.0000307, label: 'Shares, delivery' },
  intraday: { stt: [0, 0.00025], stamp: 0.00003, exch: 0.0000307, label: 'Shares, intraday' },
  futures: { stt: [0, 0.0005], stamp: 0.00002, exch: 0.0000183, label: 'Futures' },
  options: { stt: [0, 0.0015], stamp: 0.00003, exch: 0.0003553, label: 'Options (premium)' },
};
export const SEBI = 0.000001, GST = 0.18, DP = 15.34;
// brokerage: { pct, cap, flat }: pct of value capped at cap, or a flat amount per order
export function brokerage(b, value) {
  if (!b) return 0;
  if (b.flat != null) return b.flat;
  const x = (b.pct || 0) * value;
  return b.cap != null ? Math.min(x, b.cap) : x;
}
export function legCharges(seg, side, value, b) {
  const R = RATES[seg], buy = side === 'buy';
  const brk = brokerage(b, value), stt = (buy ? R.stt[0] : R.stt[1]) * value, stamp = buy ? R.stamp * value : 0,
    exch = R.exch * value, sebi = SEBI * value, gst = GST * (brk + exch + sebi), dp = seg === 'delivery' && !buy ? DP : 0;
  const parts = { Brokerage: brk, STT: stt, 'Exchange fee': exch, 'SEBI fee': sebi, GST: gst, 'Stamp duty': stamp, 'DP charge': dp };
  return { parts, total: Object.values(parts).reduce((a, x) => a + x, 0) };
}
// a round trip: buy q at pb, sell q at ps
export function roundTrip(seg, q, pb, ps, b) {
  const B = legCharges(seg, 'buy', pb * q, b), S = legCharges(seg, 'sell', ps * q, b);
  const parts = {}; for (const k of Object.keys(B.parts)) parts[k] = B.parts[k] + S.parts[k];
  const total = B.total + S.total, gross = (ps - pb) * q;
  // breakeven sell price: solve (ps - pb) q = charges(ps) by bisection (charges rise with ps)
  let lo = pb, hi = pb * 1.5 + 1;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2, c = B.total + legCharges(seg, 'sell', m * q, b).total; if ((m - pb) * q < c) lo = m; else hi = m; }
  return { parts, total, gross, net: gross - total, be: hi, beMove: hi / pb - 1 };
}
// position size: risk a share of capital between entry and stop; F&O rounds down to whole lots
export function sizeFor({ capital, riskPct, entry, stop, lot = 1, seg = 'delivery', b }) {
  const per = Math.abs(entry - stop); if (!(per > 0) || !(entry > 0)) return null;
  const risk = capital * riskPct;
  let q = Math.floor(risk / per / lot) * lot;
  // the charges of a stopped-out trade count against the risk budget
  while (q > 0) { const side = entry > stop ? roundTrip(seg, q, entry, stop, b) : roundTrip(seg, q, stop, entry, b); if (per * q + side.total <= risk) break; q -= lot; }
  const lossAtStop = q ? (entry > stop ? -roundTrip(seg, q, entry, stop, b).net : -roundTrip(seg, q, stop, entry, b).net) : 0;
  return { q, lots: q / lot, value: q * entry, risk, lossAtStop, perShare: per, shareOfCapital: (q * entry) / capital };
}
