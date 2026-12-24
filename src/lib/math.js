// Numerical helpers used across the dashboard. Pure functions, no DOM.

export const SQRT2PI = Math.sqrt(2 * Math.PI);

export function normPdf(x) { return Math.exp(-0.5 * x * x) / SQRT2PI; }

// Cumulative normal, W. J. Cody style rational approximation via erfc (accurate to ~1e-14).
export function normCdf(x) {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? 1 - 0.5 * r : 0.5 * r;
}

// Inverse normal, Acklam's algorithm with one Halley refinement step.
export function normInv(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let q, r, x;
  if (p < pl) {
    q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - pl) {
    q = p - 0.5; r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const e = normCdf(x) - p;
  const u = e * SQRT2PI * Math.exp(x * x / 2);
  return x - u / (1 + x * u / 2);
}

// Lanczos log-gamma and gamma.
const LG = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function gamma(z) {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < 8; i++) x += LG[i] / (z + i + 1);
  const t = z + 7.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

// Chi-square survival function for small integer degrees of freedom (1 or 2 are what we need).
export function chi2Sf(x, k = 1) {
  if (x <= 0) return 1;
  if (k === 1) return 2 * (1 - normCdf(Math.sqrt(x)));
  if (k === 2) return Math.exp(-x / 2);
  // Wilson–Hilferty for other k
  const z = (Math.pow(x / k, 1 / 3) - (1 - 2 / (9 * k))) / Math.sqrt(2 / (9 * k));
  return 1 - normCdf(z);
}

// Seeded random numbers (mulberry32) with a normal generator.
export function rng(seed = 7) {
  let s = seed >>> 0;
  const u = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  const n = () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let a, b, r;
    do { a = 2 * u() - 1; b = 2 * u() - 1; r = a * a + b * b; } while (r >= 1 || r === 0);
    const f = Math.sqrt(-2 * Math.log(r) / r);
    spare = b * f;
    return a * f;
  };
  return { u, n };
}

// Basic statistics -----------------------------------------------------------
export const sum = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
export const mean = (a) => (a.length ? sum(a) / a.length : NaN);
export function variance(a, ddof = 1) {
  const m = mean(a); let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - m; s += d * d; }
  return s / (a.length - ddof);
}
export const std = (a, ddof = 1) => Math.sqrt(variance(a, ddof));
export function quantile(a, q) {
  const s = Float64Array.from(a).sort();
  if (!s.length) return NaN;
  const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
export function sortedQuantile(s, q) {
  const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
export function corr(a, b) {
  const n = Math.min(a.length, b.length); let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return sab / Math.sqrt(saa * sbb);
}
export function linfit(x, y) {
  const n = x.length; const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  const b = sxy / sxx; const a = my - b * mx;
  let sse = 0, sst = 0;
  for (let i = 0; i < n; i++) { sse += (y[i] - a - b * x[i]) ** 2; sst += (y[i] - my) ** 2; }
  return { a, b, r2: 1 - sse / sst, se_b: Math.sqrt(sse / (n - 2) / sxx) };
}

// Ordinary least squares with an intercept column already in X (array of rows).
export function ols(X, y) {
  const k = X[0].length;
  const A = Array.from({ length: k }, () => new Float64Array(k));
  const v = new Float64Array(k);
  for (let i = 0; i < X.length; i++) {
    const r = X[i];
    for (let a = 0; a < k; a++) { v[a] += r[a] * y[i]; for (let b = 0; b < k; b++) A[a][b] += r[a] * r[b]; }
  }
  return solve(A, v);
}

// Gaussian elimination with partial pivoting.
export function solve(A, b) {
  const n = b.length; const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-14) continue;
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let j = r + 1; j < n; j++) s -= M[r][j] * x[j];
    x[r] = Math.abs(M[r][r]) < 1e-14 ? 0 : s / M[r][r];
  }
  return x;
}

// Cholesky factor of a symmetric positive definite matrix (array of arrays).
export function cholesky(S) {
  const n = S.length; const L = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = S[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j][j];
  }
  return L;
}

// Root finding by bisection on a bracket, then secant polishing.
export function bisect(f, lo, hi, tol = 1e-9, maxIter = 200) {
  let flo = f(lo), fhi = f(hi);
  if (!isFinite(flo) || !isFinite(fhi) || flo * fhi > 0) return NaN;
  for (let i = 0; i < maxIter; i++) {
    const mid = 0.5 * (lo + hi), fm = f(mid);
    if (Math.abs(fm) < tol || (hi - lo) / 2 < tol) return mid;
    if (fm * flo < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return 0.5 * (lo + hi);
}

// Golden-section minimiser on [a, b].
export function golden(f, a, b, tol = 1e-6) {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
  while (Math.abs(b - a) > tol) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); }
    else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
  }
  return 0.5 * (a + b);
}

// In-place radix-2 FFT on separate real and imaginary arrays.
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (2 * Math.PI / len) * (inverse ? 1 : -1);
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ar = re[i + j], ai = im[i + j];
        const br = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci;
        const bi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr;
        re[i + j] = ar + br; im[i + j] = ai + bi;
        re[i + j + len / 2] = ar - br; im[i + j + len / 2] = ai - bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

// Fractional Gaussian noise of length n (power of two) by the Davies–Harte method. Returns increments with unit variance.
export function fgn(n, H, R) {
  const m = 2 * n;
  const cov = (k) => 0.5 * (Math.abs(k + 1) ** (2 * H) - 2 * Math.abs(k) ** (2 * H) + Math.abs(k - 1) ** (2 * H));
  const re = new Float64Array(m), im = new Float64Array(m);
  for (let k = 0; k <= n; k++) re[k] = cov(k);
  for (let k = n + 1; k < m; k++) re[k] = cov(m - k);
  fft(re, im);
  const lam = re.map((v) => Math.max(v, 0));
  const wr = new Float64Array(m), wi = new Float64Array(m);
  wr[0] = Math.sqrt(lam[0] / m) * R.n();
  wr[n] = Math.sqrt(lam[n] / m) * R.n();
  for (let k = 1; k < n; k++) {
    const s = Math.sqrt(lam[k] / (2 * m));
    const a = R.n(), b = R.n();
    wr[k] = s * a; wi[k] = s * b;
    wr[m - k] = s * a; wi[m - k] = -s * b;
  }
  fft(wr, wi);
  return Array.from(wr.subarray(0, n));
}

// Empirical variogram m(2, lag) of a series, for lags 1..L.
export function variogram(y, L) {
  const out = [];
  for (let d = 1; d <= L; d++) {
    let s = 0, c = 0;
    for (let i = 0; i + d < y.length; i++) { const v = y[i + d] - y[i]; if (isFinite(v)) { s += v * v; c++; } }
    out.push(s / c);
  }
  return out;
}

// Naive estimate: slope of log m against log lag, halved.
export function hNaive(m) {
  const x = m.map((_, i) => Math.log(i + 1)), y = m.map(Math.log);
  const f = linfit(x, y);
  return { H: f.b / 2, nu2: Math.exp(f.a) };
}

// Noise-corrected fit: m(lag) = nu^2 lag^(2H) + c. c fixed (2 * noise variance) or free when c is null.
// Weighted least squares with weights 1/m^2 (relative errors). For each H the linear part is closed form.
export function hCorrected(m, c = null) {
  const lags = m.map((_, i) => i + 1);
  const w = m.map((v) => 1 / (v * v));
  const fitH = (H) => {
    const x = lags.map((d) => d ** (2 * H));
    if (c !== null) {
      let sxy = 0, sxx = 0;
      for (let i = 0; i < m.length; i++) { sxy += w[i] * x[i] * (m[i] - c); sxx += w[i] * x[i] * x[i]; }
      const nu2 = Math.max(sxy / sxx, 1e-12);
      let sse = 0; for (let i = 0; i < m.length; i++) sse += w[i] * (m[i] - nu2 * x[i] - c) ** 2;
      return { sse, nu2, c };
    }
    let s11 = 0, s12 = 0, s22 = 0, t1 = 0, t2 = 0;
    for (let i = 0; i < m.length; i++) { s11 += w[i] * x[i] * x[i]; s12 += w[i] * x[i]; s22 += w[i]; t1 += w[i] * x[i] * m[i]; t2 += w[i] * m[i]; }
    const det = s11 * s22 - s12 * s12;
    let nu2 = (t1 * s22 - t2 * s12) / det, cc = (s11 * t2 - s12 * t1) / det;
    if (cc < 0) { cc = 0; nu2 = t1 / s11; }
    if (nu2 <= 0) nu2 = 1e-12;
    let sse = 0; for (let i = 0; i < m.length; i++) sse += w[i] * (m[i] - nu2 * x[i] - cc) ** 2;
    return { sse, nu2, c: cc };
  };
  // coarse grid then golden refinement
  let best = 0.01, bs = Infinity;
  for (let H = 0.005; H <= 0.6; H += 0.005) { const s = fitH(H).sse; if (s < bs) { bs = s; best = H; } }
  const H = golden((h) => fitH(h).sse, Math.max(0.001, best - 0.006), best + 0.006, 1e-7);
  const r = fitH(H);
  return { H, nu2: r.nu2, c: r.c };
}

// Multifactor (Markov lift) approximation of the fractional kernel t^(H-1/2)/Gamma(H+1/2):
// geometric grid of mean-reversion speeds, weights from the Laplace measure of the kernel.
export function kernelFactors(H, n = 20, lo = 1e-5, hi = 1e2) {
  const a = 0.5 - H;
  const eta = Array.from({ length: n + 1 }, (_, i) => lo * Math.pow(hi / lo, i / n));
  const norm = 1 / (gamma(H + 0.5) * gamma(0.5 - H));
  const c = [], g = [];
  for (let i = 1; i <= n; i++) {
    const e0 = eta[i - 1], e1 = eta[i];
    const ci = norm * (Math.pow(e1, a) - Math.pow(e0, a)) / a;
    const gi = (a / (a + 1)) * (Math.pow(e1, a + 1) - Math.pow(e0, a + 1)) / (Math.pow(e1, a) - Math.pow(e0, a));
    c.push(ci); g.push(gi);
  }
  // The region below the grid (gamma < lo) behaves like a constant over the horizons shown; fold it into the slowest factor.
  const tail = norm * Math.pow(lo, a) / a;
  c[0] += tail;
  return { c, g };
}

// Impulse response of a unit shock entering through the kernel, k = 1..K days: R(k) = sum c_i psi_i exp(-kappa_i (k-1)).
export function impulse(H, lambda, K) {
  const { c, g } = kernelFactors(H);
  const out = [];
  for (let k = 1; k <= K; k++) {
    let s = 0;
    for (let i = 0; i < c.length; i++) {
      const kap = g[i] + lambda;
      const psi = (1 - Math.exp(-kap)) / kap;
      s += c[i] * psi * Math.exp(-kap * (k - 1));
    }
    out.push(s);
  }
  return out;
}

// Half-life: first day (interpolated) on which the response is half of its day-1 value. k counts from 1.
export function halfLife(R) {
  const target = R[0] / 2;
  for (let k = 1; k < R.length; k++) {
    if (R[k] <= target) {
      const f = (R[k - 1] - target) / (R[k - 1] - R[k]);
      return k + f; // day index of R[k-1] is k, of R[k] is k+1, so (k + f) days after day 1 => lag measured from shock day
    }
  }
  return Infinity;
}

export function histogram(values, bins = 40, lo = null, hi = null) {
  const a = values.filter(isFinite);
  const min = lo ?? Math.min(...a), max = hi ?? Math.max(...a);
  const w = (max - min) / bins || 1;
  const counts = new Array(bins).fill(0);
  for (const v of a) { let i = Math.floor((v - min) / w); if (i >= bins) i = bins - 1; if (i < 0) i = 0; counts[i]++; }
  return { x: counts.map((_, i) => min + (i + 0.5) * w), y: counts, w };
}

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const range = (n, start = 0, step = 1) => Array.from({ length: n }, (_, i) => start + i * step);
