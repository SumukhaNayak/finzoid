// Credit model functions, ported from the credit-risk-india project (src/merton.py, src/portfolio.py, ecl/ecl.py).
import { normCdf, normInv } from './math.js';

export const RISK_FREE = 0.065;
export const DD_CAP = 15;
export const PD_FLOOR = 0.0003;
export const LGD_IBBI = 1 - 0.3276;
export const LGD_REG = 0.45;
export const LGD_DOWNTURN = 0.10;
export const GRADES = ['AA or better', 'A', 'BBB', 'BB', 'B', 'C'];
const CDR = [0.0005, 0.0007, 0.0052, 0.0301, 0.0825, 0.2420];
export const GRADE_BOUNDS = CDR.slice(0, -1).map((a, i) => Math.sqrt(a * CDR[i + 1]));

export function toGrade(pd) {
  let i = 0;
  while (i < GRADE_BOUNDS.length && pd > GRADE_BOUNDS[i]) i++;
  return GRADES[i];
}

// Calibrated PD from distance to default (logistic, intercept corrected to a 1% central tendency).
export function pdFromDD(dd, par) {
  return Math.max(1 / (1 + Math.exp(-(par.intercept_prior_corrected + par.slope_dd * dd))), PD_FLOOR);
}

export function callValue(V, D, s, r, T) {
  const d1 = (Math.log(V / D) + (r + 0.5 * s * s) * T) / (s * Math.sqrt(T));
  return { c: V * normCdf(d1) - D * Math.exp(-r * T) * normCdf(d1 - s * Math.sqrt(T)), d1 };
}

// Solve E = call(V) for V by Newton's method.
export function impliedAssets(E, D, s, r, T) {
  let V = E + D * Math.exp(-r * T);
  for (let i = 0; i < 100; i++) {
    const { c, d1 } = callValue(V, D, s, r, T);
    const step = (c - E) / Math.max(normCdf(d1), 1e-8);
    V = Math.max(V - step, E);
    if (Math.abs(step) / V < 1e-10) break;
  }
  return V;
}

// Two-equation Merton solve from equity value and equity volatility: E = C(V), sigma_E E = N(d1) sigma_V V.
export function mertonSolve(E, D, sigE, r, T = 1) {
  let s = sigE * E / (E + D);
  let V = E + D;
  for (let i = 0; i < 200; i++) {
    V = impliedAssets(E, D, s, r, T);
    const { d1 } = callValue(V, D, s, r, T);
    const sNew = sigE * E / (normCdf(d1) * V);
    if (Math.abs(sNew - s) < 1e-10) { s = sNew; break; }
    s = 0.5 * s + 0.5 * sNew;
  }
  return { V, sigA: s };
}

export function distanceToDefault(V, D, sigA, mu, T = 1) {
  if (D <= 0) return DD_CAP;
  const dd = (Math.log(V / D) + (mu - 0.5 * sigA * sigA) * T) / (sigA * Math.sqrt(T));
  return Math.max(-DD_CAP, Math.min(DD_CAP, dd));
}

// Distance to default after a stress, as in src/merton.py shocked_dd.
export function shockedDD(V, sigA, D, r, eqShock, volMult = 1, debtMult = 1, T = 1) {
  if (D <= 0) return DD_CAP;
  const E0 = callValue(V, D, sigA, r, T).c;
  const s = sigA * volMult, D1 = D * debtMult;
  const V1 = impliedAssets(E0 * (1 + eqShock), D1, s, r, T);
  const dd = (Math.log(V1 / D1) + (r - 0.5 * s * s) * T) / (s * Math.sqrt(T));
  return Math.max(-DD_CAP, Math.min(DD_CAP, dd));
}

export function baselRho(pd) {
  const w = (1 - Math.exp(-50 * pd)) / (1 - Math.exp(-50));
  return 0.12 * w + 0.24 * (1 - w);
}
export function vasicekQ(pd, rho, q = 0.999) {
  return normCdf((normInv(pd) + Math.sqrt(rho) * normInv(q)) / Math.sqrt(1 - rho));
}
export function baselK(pd, lgd, m = 2.5) {
  const b = (0.11852 - 0.05478 * Math.log(pd)) ** 2;
  return (lgd * vasicekQ(pd, baselRho(pd)) - pd * lgd) * (1 + (m - 2.5) * b) / (1 - 1.5 * b);
}

// ---------------- ECL (RBI directions, ecl/ecl.py) ----------------
export const ECL = { LGD: 0.6724, LGD_BAD: 0.7724, RATE: 0.10, YEARS: 3, OLD: 0.004, FLOOR: { 1: 0.004, 2: 0.05, 3: 0.25 } };

export function pdPath(pd1, phi, normal = 0.01, years = 3) {
  const l1 = Math.log(pd1 / (1 - pd1)), l0 = Math.log(normal / (1 - normal));
  return Array.from({ length: years }, (_, t) => 1 / (1 + Math.exp(-(l0 + (l1 - l0) * phi ** t))));
}

// Scenario-weighted, discounted lifetime loss of one loan per unit EAD. Stage 1 counts the first year only.
export function eclLoan(pd1, stage, phi, scen) {
  pd1 = Math.max(pd1, PD_FLOOR);
  const path = pdPath(pd1, phi);
  let tot = 0;
  for (const { w, z, lgd } of scen) {
    let surv = 1;
    for (let t = 0; t < ECL.YEARS; t++) {
      const r = baselRho(path[t]);
      const q = normCdf((normInv(path[t]) - Math.sqrt(r) * z) / Math.sqrt(1 - r));
      const bal = 1 - t / ECL.YEARS;
      const use = t === 0 || stage >= 2 ? 1 : 0;
      tot += w * surv * q * lgd * bal / (1 + ECL.RATE) ** (t + 0.5) * use;
      surv *= 1 - q;
    }
  }
  return tot;
}

export function defaultScenarios(wGood = 1 / 6, wBad = 1 / 6, lgd = ECL.LGD, lgdBad = ECL.LGD_BAD) {
  return [
    { w: wGood, z: Math.sqrt(3), lgd: lgd - 0.05 },
    { w: 1 - wGood - wBad, z: 0, lgd },
    { w: wBad, z: -Math.sqrt(3), lgd: lgdBad },
  ];
}

export function stageOf(now, start, mult = 2.5, level = 0.01, high = 0.05) {
  return (now >= mult * start && now >= level) || now >= high ? 2 : 1;
}
