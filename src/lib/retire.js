// Retirement and withdrawal (SWP) simulation. Monthly steps. The portfolio is one blended fund with a share in equity,
// so its yearly return has mean eq × re + (1 − eq) × rd and standard deviation eq × se (debt is treated as steady).
// Yearly returns are lognormal with that mean and standard deviation; the same seed gives the same paths every time.

export function rng(seed = 1) {
  let a = seed >>> 0, spare = null;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => { if (spare != null) { const s = spare; spare = null; return s; } let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (!r || r >= 1); const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f; };
}
// monthly log-return mean and standard deviation for a fund with this equity share
export function monthly(eq, re, rd, se) {
  const m = eq * re + (1 - eq) * rd, s = eq * se;
  const v = Math.log(1 + (s * s) / ((1 + m) * (1 + m)));
  return { mu: (Math.log(1 + m) - v / 2) / 12, sd: Math.sqrt(v / 12), m, g: Math.pow(1 + m, 1 / 12) - 1 };
}
const pctl = (a, q) => { const s = Float64Array.from(a).sort(); const i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };

// ---------------------------------------------------------------- retirement
// P: age, ra (retire age), la (plan to age), exp (monthly spending today), pen (monthly pension or rent today),
// inf, sav (savings today), sip (monthly), step (yearly SIP increase), eq1 (equity share before), eq2 (after), re, rd, se
export function retirePlan(P, paths = 2000, seed = 7, over = {}) {
  const Q = { ...P, ...over };
  const A = Math.max(0, Math.round((Q.ra - Q.age) * 12)), D = Math.max(1, Math.round((Q.la - Q.ra) * 12));
  const m1 = monthly(Q.eq1, Q.re, Q.rd, Q.se), m2 = monthly(Q.eq2, Q.re, Q.rd, Q.se);
  const infM = Math.pow(1 + Q.inf, 1 / 12);
  const need = (t) => Math.max(0, Q.exp - Q.pen) * Math.pow(infM, t); // spending after pension in month t from today
  const years = Math.ceil((A + D) / 12);
  const wealth = Array.from({ length: years + 1 }, () => new Float64Array(paths));
  const atRet = new Float64Array(paths), outAt = new Float64Array(paths).fill(Infinity);
  const z = rng(seed);
  for (let p = 0; p < paths; p++) {
    let W = Q.start != null ? Q.start : Q.sav, sip = Q.sip; wealth[0][p] = W;
    const t0 = Q.start != null ? A : 0; // start at retirement when a corpus is given directly
    for (let t = t0; t < A + D; t++) {
      const mm = t < A ? m1 : m2;
      W *= Math.exp(mm.mu + mm.sd * z());
      if (t < A) { W += sip; if ((t + 1) % 12 === 0) sip *= 1 + Q.step; } else if (outAt[p] === Infinity) { W -= need(t); if (W <= 0) { outAt[p] = t; W = 0; } } else W = 0;
      if (t + 1 === A) atRet[p] = W;
      if ((t + 1) % 12 === 0) wealth[(t + 1) / 12][p] = W;
    }
    if (A === 0) atRet[p] = Q.start != null ? Q.start : Q.sav;
  }
  const ok = outAt.reduce((a, x) => a + (x === Infinity ? 1 : 0), 0) / paths;
  // the share of paths still holding money at each age
  const alive = Array.from({ length: years + 1 }, (_, y) => outAt.reduce((a, x) => a + (x >= y * 12 ? 1 : 0), 0) / paths);
  const band = wealth.map((w) => [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => pctl(w, q)));
  const ran = [...outAt].filter((x) => x < Infinity).sort((a, b) => a - b);
  const age10 = ran.length >= paths * 0.1 ? Q.age + ran[Math.floor(paths * 0.1) - 1 < 0 ? 0 : Math.floor(paths * 0.1) - 1] / 12 : null;
  return { ok, alive, band, years, A, D, atRet: { p10: pctl(atRet, 0.1), p50: pctl(atRet, 0.5), p90: pctl(atRet, 0.9) }, age10, need };
}
// the plan at the expected return: corpus at retirement, and the corpus that pays the spending until the planned age
export function retireExpected(Q) {
  const A = Math.max(0, Math.round((Q.ra - Q.age) * 12)), D = Math.max(1, Math.round((Q.la - Q.ra) * 12));
  const g1 = monthly(Q.eq1, Q.re, Q.rd, Q.se).g, g2 = monthly(Q.eq2, Q.re, Q.rd, Q.se).g, infM = Math.pow(1 + Q.inf, 1 / 12);
  const need = (t) => Math.max(0, Q.exp - Q.pen) * Math.pow(infM, t);
  const corpusFor = (sip0) => { let W = Q.sav, sip = sip0; for (let t = 0; t < A; t++) { W = W * (1 + g1) + sip; if ((t + 1) % 12 === 0) sip *= 1 + Q.step; } return W; };
  // withdrawals happen after the month's growth, as in the simulation
  let need0 = 0; for (let k = 0; k < D; k++) need0 += need(A + k) / Math.pow(1 + g2, k + 1);
  const have = corpusFor(Q.sip);
  let sipNeed = 0;
  if (have < need0) { let lo = 0, hi = Math.max(1e4, Q.exp * 20); while (corpusFor(hi) < need0 && hi < 1e9) hi *= 2; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (corpusFor(m) < need0) lo = m; else hi = m; } sipNeed = hi; }
  return { have, need0, sipNeed, spendAtRet: need(A), A, D };
}
// the smallest value of one input (sip, or start corpus) that gives at least this chance of the money lasting
export function solveFor(Q, key, target = 0.9, paths = 800) {
  const f = (v) => retirePlan(Q, paths, 11, { [key]: v }).ok;
  let lo = 0, hi = key === 'sip' ? Math.max(2e4, Q.sip * 2) : Math.max(1e6, (Q.exp - Q.pen) * 12 * 40);
  let guard = 0; while (f(hi) < target && guard++ < 12) hi *= 2;
  if (f(hi) < target) return null;
  if (f(lo) >= target) return 0;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (f(m) >= target) hi = m; else lo = m; }
  return hi;
}

// ---------------------------------------------------------------- withdrawal plan with Indian tax
// S: W0, w (monthly withdrawal), g (yearly increase), yrs, eq, re, rd, se, tax ('equity' | 'debt' | 'none'), slab, inf
// Tax: the money is put into one growth fund on 1 April at a price of 1, so every unit has the same cost and first-in
// first-out matching is exact. Each withdrawal's gain is its value minus its cost. Units held up to 12 months give
// short-term gains. Equity fund: 20% short term, 12.5% long term above Rs 1.25 lakh a year. Debt fund bought after
// 1 April 2023: all gains at the slab rate. 4% cess. The year's tax is paid on 31 March by selling more units.
export function swpPlan(S, paths = 2000, seed = 5, over = {}) {
  const Q = { ...S, ...over };
  const M = Math.round(Q.yrs * 12), mm = monthly(Q.eq, Q.re, Q.rd, Q.se), z = rng(seed);
  const bal = Array.from({ length: Q.yrs + 1 }, () => new Float64Array(paths));
  const taxY = Array.from({ length: Q.yrs }, () => new Float64Array(paths)), outAt = new Float64Array(paths).fill(Infinity), taxTot = new Float64Array(paths), wdTot = new Float64Array(paths);
  for (let p = 0; p < paths; p++) {
    const r = path(Q, M, () => mm.mu + mm.sd * z());
    for (let y = 0; y <= Q.yrs; y++) bal[y][p] = r.bal[y];
    for (let y = 0; y < Q.yrs; y++) taxY[y][p] = r.tax[y] || 0;
    outAt[p] = r.out; taxTot[p] = r.taxTot; wdTot[p] = r.wd;
  }
  const ok = outAt.reduce((a, x) => a + (x === Infinity ? 1 : 0), 0) / paths;
  return { ok, band: bal.map((b) => [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => pctl(b, q))), tax: taxY.map((t) => pctl(t, 0.5)), taxTot: pctl(taxTot, 0.5), wdTot: pctl(wdTot, 0.5), alive: Array.from({ length: Q.yrs + 1 }, (_, y) => outAt.reduce((a, x) => a + (x >= y * 12 ? 1 : 0), 0) / paths) };
}
// one path; ret() gives the month's log return. Returns balances at each year end, tax per year, when money ran out.
export function path(Q, M, ret) {
  let units = Q.W0, nav = 1, w = Q.w, st = 0, lt = 0, taxTot = 0, wd = 0, out = Infinity;
  const bal = [Q.W0], tax = [];
  const taxOf = () => {
    if (Q.tax === 'none') return 0;
    if (Q.tax === 'debt') return Math.max(0, st + lt) * Q.slab * 1.04;
    const s = st, l = lt; // a short-term loss is set off against long-term gains
    const sT = Math.max(0, s), lNet = s < 0 ? l + s : l;
    return (0.2 * sT + 0.125 * Math.max(0, lNet - 125000)) * 1.04;
  };
  for (let t = 0; t < M; t++) {
    nav *= Math.exp(ret());
    if (out === Infinity) {
      const want = w, have = units * nav, take = Math.min(want, have);
      const u = take / nav; units -= u; wd += take;
      const gain = take - u; // cost of each unit is 1
      if (t < 12) st += gain; else lt += gain;
      if (take < want - 1e-6 || units * nav < 1) { out = t; units = 0; }
    }
    if ((t + 1) % 12 === 0) {
      const y = (t + 1) / 12 - 1, T = out === Infinity ? taxOf() : taxOf();
      if (T > 0 && units > 0) { const u = Math.min(units, T / nav); units -= u; if (units * nav < 1 && out === Infinity) { out = t; units = 0; } }
      tax[y] = T; taxTot += T; st = 0; lt = 0; w *= 1 + Q.g;
      bal.push(units * nav);
    }
  }
  return { bal, tax, taxTot, wd, out };
}
// the same withdrawals from a bank fixed deposit: interest taxed each year at the slab rate with cess
export function fdPath(Q) {
  let B = Q.W0, w = Q.w, taxTot = 0, out = Infinity, accrued = 0;
  const r = Math.pow(1 + Q.rd, 1 / 12) - 1, bal = [B], tax = [];
  for (let t = 0; t < Q.yrs * 12; t++) {
    const i = B * r; B += i; accrued += i;
    if (out === Infinity) { if (B >= w) B -= w; else { out = t; B = 0; } }
    if ((t + 1) % 12 === 0) { const T = accrued * Q.slab * 1.04; B = Math.max(0, B - T); tax.push(T); taxTot += T; accrued = 0; w *= 1 + Q.g; bal.push(B); }
  }
  return { bal, tax, taxTot, out };
}
// the largest first-month withdrawal that lasts the whole period with at least this chance
export function safeW(S, target = 0.9, paths = 800) {
  const f = (w) => swpPlan(S, paths, 9, { w }).ok;
  let lo = 0, hi = S.W0 / 24;
  if (f(hi) >= target) return hi;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (f(m) >= target) lo = m; else hi = m; }
  return lo;
}

// ---------------------------------------------------------------- goals
// G: cost (today's rupees), yrs, inf (yearly rise in this goal's cost), have (saved for it today), step (yearly SIP rise)
// M: eq (equity share), re, rd, se, glide (move equity to 20% over the last 3 years)
export function goalEq(M, t, T) {
  // with the glide on, the equity share falls in a straight line to 20% (or stays, if already lower) over the last 3 years
  const left = (T - t) / 12, floor = Math.min(0.2, M.eq);
  return !M.glide || left >= 3 ? M.eq : floor + (M.eq - floor) * Math.max(0, left) / 3;
}
export function goalRun(G, M, sip, paths = 1000, seed = 3, keep = false) {
  const T = Math.max(1, Math.round(G.yrs * 12)), target = G.cost * Math.pow(1 + G.inf, G.yrs), z = rng(seed);
  const mm = Array.from({ length: T }, (_, t) => monthly(goalEq(M, t, T), M.re, M.rd, M.se));
  const end = new Float64Array(paths), band = keep ? Array.from({ length: Math.ceil(T / 12) + 1 }, () => new Float64Array(paths)) : null;
  for (let p = 0; p < paths; p++) {
    let W = G.have, s = sip; if (keep) band[0][p] = W;
    for (let t = 0; t < T; t++) { W = W * Math.exp(mm[t].mu + mm[t].sd * z()) + s; if ((t + 1) % 12 === 0) { s *= 1 + (G.step || 0); if (keep) band[(t + 1) / 12][p] = W; } }
    if (keep && T % 12) band[band.length - 1][p] = W;
    end[p] = W;
  }
  let hit = 0; for (const w of end) if (w >= target) hit++;
  return { ok: hit / paths, target, p50: pctl(end, 0.5), p10: pctl(end, 0.1), band: keep ? band.map((b) => [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => pctl(b, q))) : null };
}
// the SIP at the expected return: each month's growth uses that month's mix
export function goalSipExpected(G, M) {
  const T = Math.max(1, Math.round(G.yrs * 12)), target = G.cost * Math.pow(1 + G.inf, G.yrs);
  const g = Array.from({ length: T }, (_, t) => monthly(goalEq(M, t, T), M.re, M.rd, M.se).g);
  const fv = (sip) => { let W = G.have, s = sip; for (let t = 0; t < T; t++) { W = W * (1 + g[t]) + s; if ((t + 1) % 12 === 0) s *= 1 + (G.step || 0); } return W; };
  if (fv(0) >= target) return 0;
  let lo = 0, hi = target / T; while (fv(hi) < target) hi *= 2;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (fv(m) < target) lo = m; else hi = m; }
  return hi;
}
export function goalSip90(G, M, q = 0.9) {
  if (goalRun(G, M, 0, 600).ok >= q) return 0;
  let lo = 0, hi = Math.max(1000, goalSipExpected(G, M) * 1.5);
  let guard = 0; while (goalRun(G, M, hi, 600).ok < q && guard++ < 20) hi *= 1.6;
  for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (goalRun(G, M, m, 600).ok < q) lo = m; else hi = m; }
  return hi;
}
