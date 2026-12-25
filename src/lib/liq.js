// Liquidity measures from daily open, high, low, close and volume (the same formulas run in scripts/build_insights.py, part "liq").
// Sources of the measures:
//   Amihud (2002) illiquidity ratio, Journal of Financial Markets 5(1)
//   Amivest liquidity ratio (Cooper, Groth and Avera 1985)
//   Roll (1984) implied spread, Journal of Finance 39(4)
//   Corwin and Schultz (2012) high-low spread, Journal of Finance 67(2)
//   Abdi and Ranaldo (2017) close-high-low spread, Review of Financial Studies 30(12)
//   Lesmond, Ogden and Trzcinka (1999) zero-return days, Review of Financial Studies 12(5)
//   Pastor and Stambaugh (2003) return reversal gamma, Journal of Political Economy 111(3)
//   Kyle (1985) lambda, estimated as in Hasbrouck (2009) from daily data
//   Bangia, Diebold, Schuermann and Stroh (1999) liquidity-adjusted VaR
//   Square-root market impact (Almgren et al. 2005; Toth et al. 2011)
// Made by Sumukha K Nayak.

export const WINDOW = 250;

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sd = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const ok = (x) => x != null && isFinite(x) && x > 0;

// Corwin-Schultz spread for the pair of days (t-1, t), with their adjustment for overnight gaps
function csPair(h0, l0, c0, h1, l1) {
  if (!ok(h0) || !ok(l0) || !ok(h1) || !ok(l1) || !ok(c0)) return null;
  if (l1 > c0) { const d = l1 - c0; h1 -= d; l1 -= d; } else if (h1 < c0) { const d = c0 - h1; h1 += d; l1 += d; }
  if (!(h0 >= l0) || !(h1 >= l1) || l1 <= 0) return null;
  const b = Math.log(h0 / l0) ** 2 + Math.log(h1 / l1) ** 2;
  const g = Math.log(Math.max(h0, h1) / Math.min(l0, l1)) ** 2;
  const k = 3 - 2 * Math.SQRT2;
  const al = (Math.sqrt(2 * b) - Math.sqrt(b)) / k - Math.sqrt(g / k);
  const s = 2 * (Math.exp(al) - 1) / (1 + Math.exp(al));
  return Math.max(0, s);
}

// Ordinary least squares with an intercept: y on the columns of X; returns the coefficients
function ols(y, X) {
  const n = y.length, k = X[0].length + 1;
  if (n < k + 5) return null;
  const A = Array.from({ length: k }, () => new Array(k).fill(0)), b = new Array(k).fill(0);
  for (let i = 0; i < n; i++) {
    const row = [1, ...X[i]];
    for (let p = 0; p < k; p++) { b[p] += row[p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += row[p] * row[q]; }
  }
  for (let p = 0; p < k; p++) { // Gauss-Jordan
    let m = p; for (let r = p + 1; r < k; r++) if (Math.abs(A[r][p]) > Math.abs(A[m][p])) m = r;
    [A[p], A[m]] = [A[m], A[p]]; [b[p], b[m]] = [b[m], b[p]];
    if (Math.abs(A[p][p]) < 1e-14) return null;
    for (let r = 0; r < k; r++) if (r !== p) { const f = A[r][p] / A[p][p]; for (let q = p; q < k; q++) A[r][q] -= f * A[p][q]; b[r] -= f * b[p]; }
  }
  return b.map((x, p) => x / A[p][p]);
}

/**
 * px: a portal price record {s, o, h, l, c, a, v}; mkt (optional): the NIFTY 50 record, for the Pastor-Stambaugh gamma.
 * Returns the measures over the last `win` trading days, plus the daily spread series for the liquidity-adjusted VaR.
 */
export function measures(px, mkt = null, win = WINDOW) {
  const n = px.c.length, from = Math.max(1, n - win);
  const r = [], V = [], cs = [], ar2 = [], absR = [], kyX = [], kyY = [], dates = [];
  let zeroR = 0, zeroV = 0, days = 0;
  for (let t = from; t < n; t++) {
    const a0 = px.a[t - 1], a1 = px.a[t];
    if (!ok(a0) || !ok(a1)) continue;
    days++;
    const ret = a1 / a0 - 1, vol = px.v[t] || 0, val = ok(px.c[t]) ? px.c[t] * vol : 0;
    r.push(ret); V.push(val); dates.push(px.s + t);
    if (ret === 0) zeroR++;
    if (!vol) zeroV++;
    if (val > 0) { absR.push(Math.abs(ret) / (val / 1e9)); kyX.push(Math.sign(ret) * Math.sqrt(val / 1e7)); kyY.push(ret); }
    const s = csPair(px.h[t - 1], px.l[t - 1], px.c[t - 1], px.h[t], px.l[t]);
    if (s != null) cs.push(s);
    if (t + 1 < n && ok(px.h[t]) && ok(px.l[t]) && ok(px.c[t]) && ok(px.h[t + 1]) && ok(px.l[t + 1])) {
      const eta0 = (Math.log(px.h[t]) + Math.log(px.l[t])) / 2, eta1 = (Math.log(px.h[t + 1]) + Math.log(px.l[t + 1])) / 2, c0 = Math.log(px.c[t]);
      ar2.push(4 * (c0 - eta0) * (c0 - eta1));
    }
  }
  if (days < 60) return null;
  const traded = V.filter((x) => x > 0);
  const last60 = V.slice(-60).filter((x) => x > 0);
  // Roll: first-order autocovariance of daily returns
  let cov = 0; const mr = mean(r);
  for (let i = 1; i < r.length; i++) cov += (r[i] - mr) * (r[i - 1] - mr);
  cov /= r.length - 1;
  const sumAbs = r.reduce((x, y) => x + Math.abs(y), 0);
  const arVar = mean(ar2);
  // Kyle-type lambda: return on signed square root of traded value (Rs crore)
  const kb = kyX.length > 30 ? ols(kyY, kyX.map((x) => [x])) : null;
  // Pastor-Stambaugh gamma: next-day excess return on today's return and signed traded value (Rs 100 crore)
  let gamma = null;
  if (mkt) {
    const ma = (i) => { const j = i - mkt.s; return j >= 0 && j < mkt.a.length ? mkt.a[j] : null; };
    const ex = r.map((x, i) => { const m1 = ma(dates[i]), m0 = ma(dates[i] - 1); return ok(m1) && ok(m0) ? x - (m1 / m0 - 1) : null; });
    const y = [], X = [];
    for (let i = 0; i + 1 < r.length; i++) if (ex[i] != null && ex[i + 1] != null && dates[i + 1] === dates[i] + 1) { y.push(ex[i + 1]); X.push([r[i], Math.sign(ex[i]) * V[i] / 1e9]); }
    const b = y.length > 60 ? ols(y, X) : null;
    gamma = b ? b[2] : null;
  }
  const sdR = sd(r);
  return {
    days,
    adv: last60.length ? mean(last60) / 1e7 : 0, // Rs crore a day, last 60 days
    adv250: traded.length ? mean(traded) / 1e7 : 0,
    medv: traded.length ? [...traded].sort((x, y) => x - y)[Math.floor(traded.length / 2)] / 1e7 : 0,
    cv: traded.length > 1 ? sd(traded) / mean(traded) : null,
    amihud: absR.length ? mean(absR) * 100 : null, // % price move per Rs 100 crore traded
    amivest: sumAbs > 0 ? V.reduce((x, y) => x + y, 0) / 1e7 / (sumAbs * 100) : null, // Rs crore traded per 1% move
    roll: cov < 0 ? 2 * Math.sqrt(-cov) : 0, rollCov: cov,
    cs: cs.length ? mean(cs) : null, csSd: cs.length > 1 ? sd(cs) : null, csN: cs.length,
    ar: arVar != null ? Math.sqrt(Math.max(0, arVar)) : null,
    zero: zeroR / days, zeroVol: zeroV / days,
    kyle: kb ? kb[1] : null, // return per unit of signed sqrt(Rs crore)
    gamma, // per Rs 100 crore
    vol: sdR, // daily volatility of returns
  };
}

/** Monthly averages of the Corwin-Schultz spread and of traded value, for a history chart. */
export function monthly(px, cal, from = 0) {
  const out = new Map();
  for (let t = Math.max(1, from); t < px.c.length; t++) {
    const d = cal[px.s + t]; if (!d) continue;
    const m = d.slice(0, 7);
    if (!out.has(m)) out.set(m, { cs: [], v: [], am: [] });
    const o = out.get(m);
    const s = csPair(px.h[t - 1], px.l[t - 1], px.c[t - 1], px.h[t], px.l[t]);
    if (s != null) o.cs.push(s);
    const val = ok(px.c[t]) && px.v[t] ? px.c[t] * px.v[t] : 0;
    if (val > 0) o.v.push(val / 1e7);
    if (val > 0 && ok(px.a[t]) && ok(px.a[t - 1])) o.am.push(Math.abs(px.a[t] / px.a[t - 1] - 1) / (val / 1e9) * 100);
  }
  return [...out.entries()].filter(([, o]) => o.v.length >= 10).map(([m, o]) => ({ m, cs: mean(o.cs), adv: mean(o.v), amihud: mean(o.am) }));
}

/**
 * Cost and time to sell a position of `value` rupees.
 * part: share of the day's traded value one is willing to be (10% is a common desk rule).
 * Impact: square-root law, cost = Y * daily volatility * sqrt(position / daily traded value), with Y = 1.
 * Spread cost: half the estimated spread (Corwin-Schultz). Liquidity add-on to VaR (Bangia et al. 1999): half of (mean spread + 3 sd of spread).
 */
export function exitCost(m, value, part = 0.1) {
  if (!m || !m.adv) return null;
  const advRs = m.adv * 1e7;
  const q = value / advRs;
  const days = value / (part * advRs);
  const impact = m.vol * Math.sqrt(q);
  const half = (m.cs || 0) / 2;
  const lAdd = 0.5 * ((m.cs || 0) + 3 * (m.csSd || 0));
  return { q, days, impact, half, cost: impact + half, costRs: (impact + half) * value, lAdd, lAddRs: lAdd * value };
}

export const GRADES = [[80, 'A', 'very liquid'], [60, 'B', 'liquid'], [40, 'C', 'average'], [20, 'D', 'thin'], [0, 'E', 'illiquid']];
export const grade = (score) => (score == null ? null : GRADES.find(([lo]) => score >= lo));

export const NOTES = [
  ['Average daily traded value', 'Close times shares traded, averaged over the last 60 trading days, in Rs crore. The simplest and most used liquidity number: how much money changes hands each day.'],
  ['Amihud illiquidity', 'Average of |daily return| divided by that day\'s traded value, shown as the % price move per Rs 100 crore traded (Amihud 2002). Higher means each rupee traded moves the price more, so the stock is less liquid.'],
  ['Amivest liquidity ratio', 'Total traded value divided by the total of |daily returns|, in Rs crore per 1% move. The opposite view of Amihud: higher is more liquid.'],
  ['Roll spread', 'Bid-ask bounce makes returns on next days move against each other. Roll (1984) turns that negative autocovariance into an effective spread: 2 times the square root of minus the covariance. Shown as 0 when the covariance is positive, which happens often for liquid stocks.'],
  ['Corwin-Schultz spread', 'The daily high is usually a buy at the ask and the low a sell at the bid, so the high-low range holds both volatility and the spread. Comparing one-day and two-day ranges separates the two (Corwin and Schultz 2012). Averaged over the year, with negative estimates set to 0.'],
  ['Abdi-Ranaldo spread', 'Uses the close and the mid-range (average of log high and log low) of today and tomorrow (Abdi and Ranaldo 2017). Usually closer to the true spread than Corwin-Schultz and Roll.'],
  ['Zero-return days', 'Share of days the adjusted close did not change (Lesmond, Ogden and Trzcinka 1999). Many such days mean trading is too costly for prices to update. Rare for NSE large caps.'],
  ['Kyle lambda', 'Slope of the daily return on the signed square root of traded value (Rs crore), following Kyle (1985) and Hasbrouck (2009). A price-impact estimate: higher means a given amount of buying or selling moves the price more.'],
  ['Pastor-Stambaugh gamma', 'Next-day excess return (over NIFTY 50) regressed on today\'s return and today\'s signed traded value (Pastor and Stambaugh 2003). Illiquid stocks reverse more after heavy volume, so gamma is more negative. Very noisy for a single stock over one year; use it only in groups.'],
  ['Turnover', 'Average daily traded value times 250, divided by market value: the share of the company traded in a year.'],
  ['Liquidity score and grade', 'Percentile among all NIFTY 500 stocks and ETFs, averaging four ranks: traded value (higher is better), Amihud, Corwin-Schultz and Abdi-Ranaldo (lower is better). Grades: A 80 and above, B 60-80, C 40-60, D 20-40, E below 20.'],
  ['Days to exit and impact cost', 'Days to sell a position without being more than 10% of each day\'s traded value. Impact uses the square-root law: cost = daily volatility times the square root of (position / daily traded value) (Almgren et al. 2005; Toth et al. 2011). Half the estimated spread is added.'],
  ['Liquidity-adjusted VaR', 'Bangia, Diebold, Schuermann and Stroh (1999): add half of (average spread + 3 standard deviations of the spread) to the market VaR, the cost of selling at a bad moment.'],
];
