// Dividends from the price file.
// Yahoo's adjusted close is the close with later dividends taken out. On an ex-date the ratio of adjusted to
// plain close steps up, and the size of the step gives the dividend: D = previous close × (1 − f(before) / f(on)).
// Amounts are per share as the stock trades today (after any later split or bonus).
export function dividendsFrom(raw, cal) {
  const out = [];
  if (!raw || !raw.a) return out;
  for (let i = 1; i < raw.c.length; i++) {
    const c0 = raw.c[i - 1], c1 = raw.c[i], a0 = raw.a[i - 1], a1 = raw.a[i];
    if (!c0 || !c1 || !a0 || !a1) continue;
    const ratio = (a0 / c0) / (a1 / c1), D = c0 * (1 - ratio);
    if (ratio > 0.5 && D >= 0.1 && D / c0 > 0.0008) {
      const amt = Math.round(D * 20) / 20; // dividends are declared in steps of 5 paise or more
      out.push({ i, d: cal[raw.s + i], amt, prev: c0, open: raw.o ? raw.o[i] : null, close: c1, low: raw.l ? raw.l[i] : null });
    }
  }
  return out;
}
