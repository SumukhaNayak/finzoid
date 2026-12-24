// Valuation engine: DCF with fading assumptions, value-driver terminal value, growth projects,
// reverse DCF solvers, NPV / IRR, and option pricing for real options.
import { normCdf, bisect } from './math.js';

export function wacc(p) {
  const ke = p.rf + p.beta * p.erp;
  const kd = p.kd * (1 - p.tax);
  return { ke, kdAfter: kd, wacc: p.waccOverride > 0 ? p.waccOverride : (1 - p.dv) * ke + p.dv * kd };
}

const lerp = (a, b, f) => a + (b - a) * f;
const parseList = (s) => String(s || '').split(/[,\s]+/).map(Number).filter((x) => isFinite(x));

// Main DCF. All money in the same unit (for example Rs crore); shares in the matching unit (crore shares → value per share in Rs).
export function dcf(p) {
  const N = p.years || 10;
  const W = wacc(p).wacc;
  const out = { rows: [], W };
  let rev = p.revenue, prevRev = p.revenue;
  const pjCapex = parseList(p.projCapex);
  const pjRamp = parseList(p.projRamp);
  const pjCost = pjCapex.reduce((a, b) => a + b, 0) + (p.projSunk || 0);
  let pv = 0;
  for (let t = 1; t <= N; t++) {
    const f = Math.min(1, (t - 1) / Math.max(1, (p.fadeYears || 5) - 1));
    const g = t <= (p.fadeYears || 5) ? lerp(p.g1, p.g5, f) : lerp(p.g5, p.gT, (t - (p.fadeYears || 5)) / Math.max(1, N - (p.fadeYears || 5)));
    const m = t <= (p.fadeYears || 5) ? lerp(p.m1, p.m5, f) : p.m5;
    prevRev = rev; rev = rev * (1 + g);
    const ebitda = rev * m;
    const da = rev * p.da;
    let ebit = ebitda - da;
    // growth project (for example a new plant): lumpy capex, then EBIT as a share of its cost, ramped
    const pcx = pjCapex[t - 1] || 0;
    let pEbit = 0;
    if (pjCost > 0) {
      const ri = t - (p.projStart || 1);
      const ramp = ri < 0 ? 0 : ri < pjRamp.length ? pjRamp[ri] : 1;
      pEbit = ramp * pjCost * (p.projReturn || 0); // project return is stated as EBIT / total cost, as in the Deepak workbook
    }
    ebit += pEbit;
    const nopat = ebit * (1 - p.tax);
    const capex = rev * p.capex + pcx;
    const dnwc = p.nwc * (rev - prevRev);
    const fcff = nopat + da - capex - dnwc;
    const disc = Math.pow(1 + W, -(t - (p.midYear ? 0.5 : 0)));
    pv += fcff * disc;
    out.rows.push({ year: t, growth: g, margin: m, revenue: rev, ebitda: ebitda + pEbit, da, ebit, projectEbit: pEbit, nopat, capex, dnwc, fcff, disc, pv: fcff * disc });
  }
  const last = out.rows[N - 1];
  let tv;
  if (p.tvMethod === 'multiple') tv = last.ebitda * p.exitMultiple;
  else if (p.tvMethod === 'driver') {
    const nopat1 = last.nopat * (1 + p.gT);
    tv = (nopat1 * (1 - p.gT / Math.max(p.ronic, 1e-6))) / (W - p.gT);
  } else {
    tv = (last.fcff * (1 + p.gT)) / (W - p.gT);
  }
  const pvTV = tv * Math.pow(1 + W, -(N - (p.midYear ? 0.5 : 0)));
  const ev = pv + pvTV;
  const equity = ev - p.netDebt - (p.minority || 0) + (p.nonOp || 0);
  Object.assign(out, { pvFCF: pv, tv, pvTV, ev, equity, perShare: equity / p.shares, tvShare: pvTV / ev });
  out.impliedEVEBITDA = ev / (p.revenue * p.m1);
  out.marketEV = p.price * p.shares + p.netDebt + (p.minority || 0) - (p.nonOp || 0);
  out.upside = out.perShare / p.price - 1;
  return out;
}

// Solve for one input so that the value per share equals the market price.
export function solveFor(p, key, lo, hi) {
  const f = (x) => dcf({ ...p, [key]: x }).perShare - p.price;
  return bisect(f, lo, hi, 1e-7);
}
// Scale the whole growth path (g1 and g5 together) to hit the price.
export function solveGrowthShift(p) {
  const f = (s) => dcf({ ...p, g1: p.g1 + s, g5: p.g5 + s }).perShare - p.price;
  return bisect(f, -0.3, 0.6, 1e-7);
}

export function npv(rate, cfs, t0 = 0) {
  return cfs.reduce((a, c, i) => a + c / Math.pow(1 + rate, i + t0), 0);
}
export function irr(cfs) {
  const f = (r) => npv(r, cfs);
  let lo = -0.99, hi = 1;
  while (f(hi) > 0 && hi < 100) hi *= 2;
  if (f(lo) * f(hi) > 0) return NaN;
  return bisect(f, lo, hi, 1e-9);
}
export function mirr(cfs, finance, reinvest) {
  const n = cfs.length - 1;
  let pvNeg = 0, fvPos = 0;
  cfs.forEach((c, i) => { if (c < 0) pvNeg += c / Math.pow(1 + finance, i); else fvPos += c * Math.pow(1 + reinvest, n - i); });
  return Math.pow(fvPos / -pvNeg, 1 / n) - 1;
}

// Black–Scholes with a continuous yield q (for real options q is the value lost each year by waiting).
export function bsCall(S, K, T, r, v, q = 0) {
  if (T <= 0 || v <= 0) return Math.max(S * Math.exp(-q * T) - K * Math.exp(-r * T), 0);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * v * v) * T) / (v * Math.sqrt(T)), d2 = d1 - v * Math.sqrt(T);
  return S * Math.exp(-q * T) * normCdf(d1) - K * Math.exp(-r * T) * normCdf(d2);
}
export function bsPut(S, K, T, r, v, q = 0) {
  return bsCall(S, K, T, r, v, q) - S * Math.exp(-q * T) + K * Math.exp(-r * T);
}

// Cox–Ross–Rubinstein binomial tree, American exercise. Returns value and the tree (for small n).
export function crr(S, K, T, r, v, n, type = 'call', q = 0, keepTree = false) {
  const dt = T / n, u = Math.exp(v * Math.sqrt(dt)), d = 1 / u;
  const p = (Math.exp((r - q) * dt) - d) / (u - d), disc = Math.exp(-r * dt);
  const pay = (s) => (type === 'call' ? Math.max(s - K, 0) : Math.max(K - s, 0));
  let vals = Array.from({ length: n + 1 }, (_, j) => pay(S * u ** j * d ** (n - j)));
  const tree = keepTree ? [vals.map((x, j) => ({ s: S * u ** j * d ** (n - j), v: x, ex: x > 0 }))] : null;
  for (let i = n - 1; i >= 0; i--) {
    const nv = [];
    for (let j = 0; j <= i; j++) {
      const s = S * u ** j * d ** (i - j);
      const cont = disc * (p * vals[j + 1] + (1 - p) * vals[j]);
      const ex = pay(s);
      nv.push(Math.max(cont, ex));
      if (keepTree) (tree[n - i] = tree[n - i] || []).push({ s, v: Math.max(cont, ex), ex: ex > cont && ex > 0 });
    }
    vals = nv;
  }
  return { value: vals[0], tree: keepTree ? tree.reverse() : null, p, u, d };
}
