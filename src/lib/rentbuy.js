// Rent or buy a home. Both people spend the same money each month; whoever spends less on housing invests the gap.
// P: price, down (share), costs (stamp duty and registration, share of price), rate (loan, a year), yrs (loan term),
// rent (a month), rg (rent rise a year), hg (house price rise a year), r (investment return a year),
// maint (upkeep and property tax, share of house value a year), sell (cost to sell, share), N (years compared),
// slab (tax rate for the interest deduction, 0 = new regime), taxInv (tax on investment gains at the end).
export function emi(L, rate, yrs) { const i = rate / 12, n = yrs * 12; return i ? L * i * Math.pow(1 + i, n) / (Math.pow(1 + i, n) - 1) : L / n; }

export function rentBuy(X) {
  const im = Math.pow(1 + X.r, 1 / 12) - 1, L = X.P * (1 - X.down), E = emi(L, X.rate, X.yrs);
  let bal = L, inv = 0, rinv = X.P * X.down + X.P * X.costs, rent = X.rent, house = X.P, intYr = 0;
  let buyPaid = X.P * X.down + X.P * X.costs, rentPaid = 0, invB = 0, invR = rinv;
  const years = [];
  for (let m = 1; m <= X.N * 12; m++) {
    const int = bal * X.rate / 12, pay = bal > 1e-6 ? Math.min(E, bal + int) : 0;
    bal = Math.max(0, bal + int - pay); intYr += pay ? int : 0;
    const upkeep = house * X.maint / 12;
    const out = pay + upkeep;
    // the one who spends less on housing this month invests the difference
    inv *= 1 + im; rinv *= 1 + im;
    const gap = out - rent;
    if (gap > 0) { rinv += gap; invR += gap; } else { inv -= gap; invB -= gap; }
    buyPaid += out; rentPaid += rent;
    if (m % 12 === 0) {
      // old regime: interest on a self-occupied home deducted up to Rs 2 lakh a year; the tax saved is invested
      if (X.slab > 0) { const saved = Math.min(intYr, 200000) * X.slab * 1.04; inv += saved; invB += saved; }
      intYr = 0;
      house *= 1 + X.hg; rent *= 1 + X.rg;
      const y = m / 12;
      const gainH = Math.max(0, house * (1 - X.sell) - X.P * (1 + X.costs));
      const taxG = (g) => (X.taxInv ? Math.max(0, g - 125000) * 0.125 * 1.04 : 0);
      const buyNW = house * (1 - X.sell) - bal - (X.taxInv ? gainH * 0.125 * 1.04 : 0) + inv - taxG(inv - invB);
      const rentNW = rinv - taxG(rinv - invR);
      years.push({ y, house, bal, inv, rinv, buyNW, rentNW, rent: rent / (1 + X.rg), emi: bal > 0 || y <= X.yrs ? E : 0 });
    }
  }
  const be = years.find((x) => x.buyNW >= x.rentNW);
  return { E, L, years, end: years[years.length - 1], breakeven: be ? be.y : null, buyPaid, rentPaid, up: X.P * (X.down + X.costs) };
}
