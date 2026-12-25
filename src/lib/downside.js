// Downside analysis: how a portfolio and each holding behave when the market falls.
// Measures:
// - Downside and upside beta (Bawa and Lindenberg 1977; Ang, Chen and Xing 2006): the beta measured only on days the
//   NIFTY 50 is below (or above) its average day. Estrada's (2002) semi-variance beta uses min(.,0) of both series.
// - Downside and upside correlation, daily capture ratios, tail beta (NIFTY's worst 5% of days) and lower tail
//   dependence (how often the portfolio is in its own worst 5% when NIFTY is in its worst 5%).
// - Semi-deviation, expected shortfall, drawdown depth, length and time under water, worst rolling windows,
//   and how the portfolio did on days NIFTY fell more than 2%.
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);

function betaPair(x, m, sel) {
  const mx = mean(x), mm = mean(m);
  let c = 0, v = 0, n = 0;
  for (let i = 0; i < x.length; i++) if (sel(m[i] - mm)) { c += (x[i] - mx) * (m[i] - mm); v += (m[i] - mm) ** 2; n++; }
  return n > 20 && v > 0 ? c / v : null;
}
function corrSel(x, m, sel) {
  const xi = [], mi = [];
  const mm = mean(m);
  for (let i = 0; i < x.length; i++) if (sel(m[i] - mm)) { xi.push(x[i]); mi.push(m[i]); }
  if (xi.length < 20) return null;
  const a = mean(xi), b = mean(mi);
  let c = 0, va = 0, vb = 0;
  for (let i = 0; i < xi.length; i++) { c += (xi[i] - a) * (mi[i] - b); va += (xi[i] - a) ** 2; vb += (mi[i] - b) ** 2; }
  return c / Math.sqrt(va * vb);
}
function estrada(x, m) {
  const mx = mean(x), mm = mean(m);
  let c = 0, v = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.min(x[i] - mx, 0), b = Math.min(m[i] - mm, 0); c += a * b; v += b * b; }
  return v > 0 ? c / v : null;
}
const quant = (a, p) => { const s = Float64Array.from(a).sort(); const k = (s.length - 1) * p, lo = Math.floor(k); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (k - lo); };

// one return series against the market
export function measures(x, m) {
  const down = m.map((v, i) => [x[i], v]).filter(([, v]) => v < 0), up = m.map((v, i) => [x[i], v]).filter(([, v]) => v > 0);
  const capD = down.length ? mean(down.map((p) => p[0])) / mean(down.map((p) => p[1])) : null;
  const capU = up.length ? mean(up.map((p) => p[0])) / mean(up.map((p) => p[1])) : null;
  const q5m = quant(m, 0.05), q5x = quant(x, 0.05);
  const tailIdx = m.map((v, i) => (v <= q5m ? i : -1)).filter((i) => i >= 0);
  const tailBeta = tailIdx.length ? mean(tailIdx.map((i) => x[i])) / mean(tailIdx.map((i) => m[i])) : null;
  const tailDep = tailIdx.length ? tailIdx.filter((i) => x[i] <= q5x).length / tailIdx.length : null;
  const beta = betaPair(x, m, () => true);
  const bD = betaPair(x, m, (d) => d < 0), bU = betaPair(x, m, (d) => d > 0);
  return { beta, bD, bU, asym: bD != null && bU != null ? bD - bU : null, bEst: estrada(x, m), cD: corrSel(x, m, (d) => d < 0), cU: corrSel(x, m, (d) => d > 0), capD, capU, tailBeta, tailDep };
}

function drawdowns(r) {
  let v = 1, pk = 1, under = 0, start = -1, longest = 0, cur = 0;
  const dd = [];
  const spells = [];
  for (let i = 0; i < r.length; i++) {
    v *= 1 + r[i];
    if (v >= pk) { if (start >= 0) { spells.push(i - start); start = -1; } pk = v; cur = 0; } else { if (start < 0) start = i; under++; cur = i - start + 1; }
    dd.push(v / pk - 1);
    longest = Math.max(longest, cur);
  }
  return { dd, under: under / r.length, longest, current: cur, spells };
}
function worstRolling(r, n) {
  if (r.length < n) return null;
  let lg = 0; for (let i = 0; i < n; i++) lg += Math.log(1 + r[i]);
  let w = lg;
  for (let i = n; i < r.length; i++) { lg += Math.log(1 + r[i]) - Math.log(1 + r[i - n]); if (lg < w) w = lg; }
  return Math.exp(w) - 1;
}

/** P: Portfolio Lab data (r, rb, A.R, A.dates, w, names, ids) */
export function downside(P) {
  const r = P.r, m = P.rb, D = P.A.dates;
  const pm = measures(r, m), bm = measures(m, m);
  const semi = Math.sqrt(r.reduce((a, x) => a + Math.min(0, x - mean(r)) ** 2, 0) / r.length) * Math.sqrt(252);
  const semiB = Math.sqrt(m.reduce((a, x) => a + Math.min(0, x - mean(m)) ** 2, 0) / m.length) * Math.sqrt(252);
  const es = (a, p) => { const q = quant(a, p); const t = a.filter((x) => x <= q); return -mean(t); };
  const ddP = drawdowns(r), ddB = drawdowns(m);
  const crash = m.map((v, i) => (v <= -0.02 ? i : -1)).filter((i) => i >= 0);
  const crashP = crash.length ? mean(crash.map((i) => r[i])) : null, crashB = crash.length ? mean(crash.map((i) => m[i])) : null;
  const crashWorse = crash.length ? crash.filter((i) => r[i] < m[i]).length / crash.length : null;
  // per holding
  const per = P.ids.map((id, k) => {
    const x = P.A.R[k], q = measures(x, m);
    return { id, name: P.names[k], w: P.w[k], ...q, semi: Math.sqrt(x.reduce((a, v) => a + Math.min(0, v - mean(x)) ** 2, 0) / x.length) * Math.sqrt(252), es95: es(x, 0.05) };
  });
  const totD = per.reduce((a, p) => a + p.w * (p.bD ?? 0), 0);
  per.forEach((p) => { p.shareD = totD ? (p.w * (p.bD ?? 0)) / totD : null; });
  // rolling one-year downside beta, stepped by a week
  const roll = [];
  if (r.length > 300) for (let e = 252; e <= r.length; e += 5) roll.push([D[e - 1], betaPair(r.slice(e - 252, e), m.slice(e - 252, e), (d) => d < 0), betaPair(r.slice(e - 252, e), m.slice(e - 252, e), (d) => d > 0)]);
  return {
    p: pm, b: bm, semi, semiB, es95: es(r, 0.05), es99: es(r, 0.01), es95B: es(m, 0.05), es99B: es(m, 0.01),
    dd: ddP.dd, ddB: ddB.dd, mdd: Math.min(...ddP.dd), mddB: Math.min(...ddB.dd), under: ddP.under, underB: ddB.under, longest: ddP.longest, longestB: ddB.longest, curDays: ddP.current,
    w21: worstRolling(r, 21), w21B: worstRolling(m, 21), w63: worstRolling(r, 63), w63B: worstRolling(m, 63),
    crashN: crash.length, crashP, crashB, crashWorse,
    lossDays: r.filter((x) => x < 0).length / r.length, avgLoss: mean(r.filter((x) => x < 0)), avgLossB: mean(m.filter((x) => x < 0)),
    per, roll, dates: D, r, m,
  };
}
