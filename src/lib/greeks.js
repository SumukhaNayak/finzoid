// Black-Scholes-Merton price and Greeks for a European option on a stock or index paying a continuous dividend yield q.
// Formulas: Haug, "The Complete Guide to Option Pricing Formulas" (2nd ed., 2007), ch. 2. All in raw units:
// per 1.00 of volatility, per year of time, per 1.00 of rate. Time Greeks (theta, charm, color, veta) are the change as
// one unit of calendar time passes (so theta is usually negative). Checked against finite differences in tests.
import { normCdf as N, normPdf as n } from './math.js';

export function bsm(S, K, T, r, q, v, type) {
  const call = type === 'C';
  if (T <= 0 || v <= 0) {
    const p = Math.max(call ? S - K : K - S, 0);
    return { price: p, delta: call ? (S > K ? 1 : 0) : S < K ? -1 : 0, gamma: 0, vega: 0, theta: 0, rho: 0, epsilon: 0, vanna: 0, volga: 0, charm: 0, speed: 0, zomma: 0, color: 0, veta: 0, ultima: 0, dualDelta: call ? (S > K ? -1 : 0) : S < K ? 1 : 0, dualGamma: 0, lambda: 0 };
  }
  const sT = Math.sqrt(T), vs = v * sT;
  const d1 = (Math.log(S / K) + (r - q + 0.5 * v * v) * T) / vs, d2 = d1 - vs;
  const eq = Math.exp(-q * T), er = Math.exp(-r * T), pd = n(d1);
  const Nd1 = N(d1), Nd2 = N(d2), Nm1 = N(-d1), Nm2 = N(-d2);
  const price = call ? S * eq * Nd1 - K * er * Nd2 : K * er * Nm2 - S * eq * Nm1;
  const delta = call ? eq * Nd1 : -eq * Nm1;
  const gamma = eq * pd / (S * vs);
  const vega = S * eq * pd * sT;
  const base = -S * eq * pd * v / (2 * sT);
  const theta = call ? base - r * K * er * Nd2 + q * S * eq * Nd1 : base + r * K * er * Nm2 - q * S * eq * Nm1;
  const rho = call ? K * T * er * Nd2 : -K * T * er * Nm2;
  const epsilon = call ? -S * T * eq * Nd1 : S * T * eq * Nm1;
  const vanna = -eq * pd * d2 / v;
  const volga = vega * d1 * d2 / v;
  const ch = eq * pd * (2 * (r - q) * T - d2 * vs) / (2 * T * vs);
  const charm = call ? q * eq * Nd1 - ch : -q * eq * Nm1 - ch;
  const speed = -gamma / S * (d1 / vs + 1);
  const zomma = gamma * (d1 * d2 - 1) / v;
  const color = eq * pd / (2 * S * T * vs) * (2 * q * T + 1 + (2 * (r - q) * T - d2 * vs) * d1 / vs);
  const veta = S * eq * pd * sT * (q + (r - q) * d1 / vs - (1 + d1 * d2) / (2 * T));
  const ultima = -vega / (v * v) * (d1 * d2 * (1 - d1 * d2) + d1 * d1 + d2 * d2);
  const dualDelta = call ? -er * Nd2 : er * Nm2;
  const dualGamma = er * n(d2) / (K * vs);
  const lambda = price > 1e-12 ? delta * S / price : 0;
  return { price, delta, gamma, vega, theta, rho, epsilon, vanna, volga, charm, speed, zomma, color, veta, ultima, dualDelta, dualGamma, lambda, d1, d2 };
}

// How each Greek is shown: scale from raw units to display units, and what it means.
export const GREEKS = [
  { k: 'delta', name: 'Delta', order: 1, scale: 1, unit: 'per 1 point of the underlying', text: 'change in value for a 1-point move in the underlying' },
  { k: 'gamma', name: 'Gamma', order: 2, scale: 1, unit: 'delta per 1 point', text: 'change in delta for a 1-point move' },
  { k: 'vega', name: 'Vega', order: 1, scale: 0.01, unit: 'per 1 vol point', text: 'change in value when implied volatility rises 1 point' },
  { k: 'theta', name: 'Theta', order: 1, scale: 1 / 365, unit: 'per calendar day', text: 'change in value as one day passes' },
  { k: 'rho', name: 'Rho', order: 1, scale: 0.01, unit: 'per 1% interest rate', text: 'change in value when the interest rate rises 1 point' },
  { k: 'epsilon', name: 'Epsilon (dividend rho)', order: 1, scale: 0.01, unit: 'per 1% dividend yield', text: 'change in value when the dividend yield rises 1 point' },
  { k: 'vanna', name: 'Vanna', order: 2, scale: 0.01, unit: 'delta per 1 vol point', text: 'change in delta when volatility rises 1 point (also: change in vega for a 1-point move)' },
  { k: 'volga', name: 'Volga (vomma)', order: 2, scale: 0.0001, unit: 'vega per 1 vol point', text: 'change in vega when volatility rises 1 point: how convex the value is in volatility' },
  { k: 'charm', name: 'Charm (delta decay)', order: 2, scale: 1 / 365, unit: 'delta per day', text: 'change in delta as one day passes, with nothing else moving' },
  { k: 'veta', name: 'Veta (vega decay)', order: 2, scale: 1 / 36500, unit: 'vega per day', text: 'change in vega (per vol point) as one day passes' },
  { k: 'speed', name: 'Speed', order: 3, scale: 1, unit: 'gamma per 1 point', text: 'change in gamma for a 1-point move' },
  { k: 'zomma', name: 'Zomma', order: 3, scale: 0.01, unit: 'gamma per 1 vol point', text: 'change in gamma when volatility rises 1 point' },
  { k: 'color', name: 'Color (gamma decay)', order: 3, scale: 1 / 365, unit: 'gamma per day', text: 'change in gamma as one day passes' },
  { k: 'ultima', name: 'Ultima', order: 3, scale: 1e-6, unit: 'volga per 1 vol point', text: 'change in volga when volatility rises 1 point' },
  { k: 'dualDelta', name: 'Dual delta', order: 1, scale: 1, unit: 'per 1 point of strike', text: 'change in value for a 1-point higher strike; minus the call\'s dual delta is the risk-neutral chance of ending in the money' },
];

// Sum Greeks over legs [type 'C'|'P'|'F', qty, strike] with multiplier m (lot size); futures carry delta only (rho ignored).
export function position(legs, S, T, r, q, v, m = 1, ivOf = null) {
  const out = { price: 0 }; for (const g of GREEKS) out[g.k] = 0;
  for (const [t, qty, K, iv] of legs) {
    if (t === 'F') { out.price += qty * m * S; out.delta += qty * m; continue; }
    const o = bsm(S, K, T, r, q, iv ?? (ivOf ? ivOf(K) : v), t);
    out.price += qty * m * o.price;
    for (const g of GREEKS) out[g.k] += qty * m * o[g.k];
  }
  return out;
}
