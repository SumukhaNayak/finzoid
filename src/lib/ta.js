// Technical indicators and a long-or-cash backtester on daily bars.
// Every indicator returns an array as long as its input, with null where there is not yet enough history.
// The same definitions are used in scripts/build_insights.py (part "ta") for the daily scanner.

const ok = (v) => v !== null && v !== undefined && Number.isFinite(v);

export function sma(x, n) {
  const out = new Array(x.length).fill(null);
  let s = 0, k = 0;
  for (let i = 0; i < x.length; i++) {
    if (!ok(x[i])) { s = 0; k = 0; continue; }
    s += x[i]; k++;
    if (k > n) { s -= x[i - n]; k = n; }
    if (k === n) out[i] = s / n;
  }
  return out;
}

// Exponential average seeded with the simple average of the first n values; alpha = 2/(n+1), or 1/n for Wilder's version.
function expo(x, n, alpha) {
  const out = new Array(x.length).fill(null);
  let f = x.findIndex(ok);
  if (f < 0 || f + n > x.length) return out;
  let s = 0;
  for (let i = f; i < f + n; i++) s += x[i];
  let e = s / n; out[f + n - 1] = e;
  for (let i = f + n; i < x.length; i++) { if (ok(x[i])) e = alpha * x[i] + (1 - alpha) * e; out[i] = e; }
  return out;
}
export const ema = (x, n) => expo(x, n, 2 / (n + 1));
export const rma = (x, n) => expo(x, n, 1 / n);

export function rsi(c, n = 14) {
  const g = [null], l = [null];
  for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g.push(Math.max(d, 0)); l.push(Math.max(-d, 0)); }
  const ag = rma(g, n), al = rma(l, n);
  return c.map((_, i) => (ag[i] == null ? null : al[i] === 0 ? 100 : 100 - 100 / (1 + ag[i] / al[i])));
}

export function macd(c, f = 12, s = 26, sig = 9) {
  const ef = ema(c, f), es = ema(c, s);
  const m = c.map((_, i) => (ef[i] == null || es[i] == null ? null : ef[i] - es[i]));
  const sg = ema(m, sig);
  return { macd: m, signal: sg, hist: m.map((v, i) => (v == null || sg[i] == null ? null : v - sg[i])) };
}

export function bollinger(c, n = 20, k = 2) {
  const mid = sma(c, n), up = [], lo = [], pb = [], bw = [];
  for (let i = 0; i < c.length; i++) {
    if (mid[i] == null) { up.push(null); lo.push(null); pb.push(null); bw.push(null); continue; }
    let v = 0; for (let j = i - n + 1; j <= i; j++) v += (c[j] - mid[i]) ** 2;
    const sd = Math.sqrt(v / n); // population standard deviation, as Bollinger defines it
    up.push(mid[i] + k * sd); lo.push(mid[i] - k * sd);
    pb.push(sd ? (c[i] - (mid[i] - k * sd)) / (2 * k * sd) : 0.5); bw.push(mid[i] ? (2 * k * sd) / mid[i] : null);
  }
  return { mid, up, lo, pctB: pb, width: bw };
}

export function trueRange(h, l, c) {
  return c.map((_, i) => (i === 0 ? h[0] - l[0] : Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]))));
}
export const atr = (h, l, c, n = 14) => rma(trueRange(h, l, c), n);

export function rollMax(x, n, skipToday = false) {
  const out = new Array(x.length).fill(null);
  for (let i = 0; i < x.length; i++) {
    const a = skipToday ? i - n : i - n + 1, b = skipToday ? i - 1 : i;
    if (a < 0) continue;
    let m = -Infinity; for (let j = a; j <= b; j++) if (x[j] > m) m = x[j];
    out[i] = m;
  }
  return out;
}
export function rollMin(x, n, skipToday = false) {
  const out = new Array(x.length).fill(null);
  for (let i = 0; i < x.length; i++) {
    const a = skipToday ? i - n : i - n + 1, b = skipToday ? i - 1 : i;
    if (a < 0) continue;
    let m = Infinity; for (let j = a; j <= b; j++) if (x[j] < m) m = x[j];
    out[i] = m;
  }
  return out;
}

// Stochastic oscillator: %K compares the close with the range of the last k days; %D is its d-day average.
export function stoch(h, l, c, k = 14, d = 3) {
  const hh = rollMax(h, k), ll = rollMin(l, k);
  const K = c.map((v, i) => (hh[i] == null ? null : hh[i] === ll[i] ? 50 : (100 * (v - ll[i])) / (hh[i] - ll[i])));
  return { k: K, d: sma(K, d) };
}

// Average directional index (Wilder): strength of a trend, whatever its direction.
export function adx(h, l, c, n = 14) {
  const pdm = [0], mdm = [0];
  for (let i = 1; i < c.length; i++) {
    const up = h[i] - h[i - 1], dn = l[i - 1] - l[i];
    pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0);
  }
  const tr = rma(trueRange(h, l, c), n), sp = rma(pdm, n), sm = rma(mdm, n);
  const pdi = tr.map((t, i) => (t ? (100 * sp[i]) / t : null)), mdi = tr.map((t, i) => (t ? (100 * sm[i]) / t : null));
  const dx = pdi.map((p, i) => (p == null || mdi[i] == null || p + mdi[i] === 0 ? null : (100 * Math.abs(p - mdi[i])) / (p + mdi[i])));
  return { adx: rma(dx, n), pdi, mdi };
}

// Chandelier exit (LeBeau): the highest high of the last n days minus k average true ranges.
export function chandelier(h, l, c, n = 22, k = 3) {
  const hh = rollMax(h, n), a = atr(h, l, c, n);
  return c.map((_, i) => (hh[i] == null || a[i] == null ? null : hh[i] - k * a[i]));
}

export function obv(c, v) {
  let s = 0; return c.map((x, i) => { if (i && v && ok(v[i])) s += x > c[i - 1] ? v[i] : x < c[i - 1] ? -v[i] : 0; return s; });
}

export function change(c, n) { return c.map((v, i) => (i >= n ? v / c[i - n] - 1 : null)); }

export const crossUp = (a, b, i) => i > 0 && ok(a[i]) && ok(b[i]) && ok(a[i - 1]) && ok(b[i - 1]) && a[i - 1] <= b[i - 1] && a[i] > b[i];
export const crossDown = (a, b, i) => i > 0 && ok(a[i]) && ok(b[i]) && ok(a[i - 1]) && ok(b[i - 1]) && a[i - 1] >= b[i - 1] && a[i] < b[i];
export function lastCross(a, b, from = 0) {
  for (let i = a.length - 1; i > from; i--) { if (crossUp(a, b, i)) return { i, up: true }; if (crossDown(a, b, i)) return { i, up: false }; }
  return null;
}

// ------------------------------------------------------------------ rules for the backtester and the signals
// Each rule returns two arrays of booleans: enter[i] (be invested) and exit[i] (leave), decided on the close of day i.
const lt = (a, b) => ok(a) && ok(b) && a < b, gt = (a, b) => ok(a) && ok(b) && a > b;
export const RULES = {
  ma: {
    name: 'Moving-average crossover', short: 'MA cross',
    params: [['fast', 'Fast average (days)', 50, 2, 250], ['slow', 'Slow average (days)', 200, 5, 400]],
    text: (p) => `Invested while the ${p.fast}-day average is above the ${p.slow}-day average; out when it falls below.`,
    make: (B, p) => { const f = sma(B.c, p.fast), s = sma(B.c, p.slow); return { enter: f.map((v, i) => gt(v, s[i])), exit: f.map((v, i) => lt(v, s[i])), lines: [[`SMA ${p.fast}`, f], [`SMA ${p.slow}`, s]] }; },
    grid: { a: ['fast', [10, 20, 30, 50, 75, 100]], b: ['slow', [50, 100, 150, 200, 250, 300]], valid: (a, b) => a < b },
  },
  trend: {
    name: 'Price above its moving average', short: 'Trend filter',
    params: [['n', 'Average (days)', 200, 5, 400]],
    text: (p) => `Invested while the close is above its ${p.n}-day average; out when it closes below.`,
    make: (B, p) => { const s = sma(B.c, p.n); return { enter: B.c.map((v, i) => gt(v, s[i])), exit: B.c.map((v, i) => lt(v, s[i])), lines: [[`SMA ${p.n}`, s]] }; },
    grid: { a: ['n', [20, 50, 100, 150, 200, 250, 300]] },
  },
  rsi: {
    name: 'RSI buy-the-dip', short: 'RSI dip',
    params: [['n', 'RSI length (days)', 14, 2, 50], ['lo', 'Buy below', 30, 1, 60], ['hi', 'Sell above', 55, 40, 99], ['f', 'Only above the 200-day average (1 = yes)', 1, 0, 1]],
    text: (p) => `Buys when RSI(${p.n}) falls below ${p.lo}${p.f ? ' while the close is above its 200-day average' : ''}; sells when RSI rises above ${p.hi}.`,
    make: (B, p) => { const r = rsi(B.c, p.n), s = sma(B.c, 200); return { enter: r.map((v, i) => lt(v, p.lo) && (!p.f || gt(B.c[i], s[i]))), exit: r.map((v) => gt(v, p.hi)), osc: ['RSI', r, [p.lo, p.hi]] }; },
    grid: { a: ['lo', [10, 20, 25, 30, 35, 40]], b: ['hi', [50, 55, 60, 65, 70, 80]], valid: (a, b) => a < b },
  },
  bbrev: {
    name: 'Bollinger band reversion', short: 'BB reversion',
    params: [['n', 'Band length (days)', 20, 5, 100], ['k', 'Width (standard deviations)', 2, 0.5, 4]],
    text: (p) => `Buys when the close falls below the lower band (${p.n} days, ${p.k} SD); sells when it closes above the middle band.`,
    make: (B, p) => { const b = bollinger(B.c, p.n, p.k); return { enter: B.c.map((v, i) => lt(v, b.lo[i])), exit: B.c.map((v, i) => gt(v, b.mid[i])), lines: [['Upper band', b.up], ['Middle band', b.mid], ['Lower band', b.lo]] }; },
    grid: { a: ['n', [10, 15, 20, 30, 50]], b: ['k', [1, 1.5, 2, 2.5, 3]] },
  },
  bbbrk: {
    name: 'Bollinger band breakout', short: 'BB breakout',
    params: [['n', 'Band length (days)', 20, 5, 100], ['k', 'Width (standard deviations)', 2, 0.5, 4]],
    text: (p) => `Buys when the close rises above the upper band (${p.n} days, ${p.k} SD); sells when it closes below the middle band.`,
    make: (B, p) => { const b = bollinger(B.c, p.n, p.k); return { enter: B.c.map((v, i) => gt(v, b.up[i])), exit: B.c.map((v, i) => lt(v, b.mid[i])), lines: [['Upper band', b.up], ['Middle band', b.mid], ['Lower band', b.lo]] }; },
    grid: { a: ['n', [10, 15, 20, 30, 50]], b: ['k', [1, 1.5, 2, 2.5, 3]] },
  },
  macd: {
    name: 'MACD crossover', short: 'MACD',
    params: [['f', 'Fast EMA (days)', 12, 2, 50], ['s', 'Slow EMA (days)', 26, 5, 100], ['g', 'Signal line (days)', 9, 2, 30]],
    text: (p) => `Invested while MACD(${p.f}, ${p.s}) is above its ${p.g}-day signal line; out when it is below.`,
    make: (B, p) => { const m = macd(B.c, p.f, p.s, p.g); return { enter: m.macd.map((v, i) => gt(v, m.signal[i])), exit: m.macd.map((v, i) => lt(v, m.signal[i])), osc: ['MACD histogram', m.hist, [0]] }; },
    grid: { a: ['f', [5, 8, 12, 16, 20]], b: ['s', [20, 26, 35, 50, 70]], valid: (a, b) => a < b },
  },
  donch: {
    name: 'Donchian channel breakout', short: 'Breakout',
    params: [['n', 'Buy above the high of (days)', 20, 5, 250], ['m', 'Sell below the low of (days)', 10, 3, 250]],
    text: (p) => `Buys when the close is above the highest high of the previous ${p.n} days; sells when it is below the lowest low of the previous ${p.m} days.`,
    make: (B, p) => { const hh = rollMax(B.h, p.n, true), ll = rollMin(B.l, p.m, true); return { enter: B.c.map((v, i) => gt(v, hh[i])), exit: B.c.map((v, i) => lt(v, ll[i])), lines: [[`${p.n}-day high`, hh], [`${p.m}-day low`, ll]] }; },
    grid: { a: ['n', [10, 20, 40, 55, 100]], b: ['m', [5, 10, 20, 40]] },
  },
  mom: {
    name: 'Time-series momentum', short: 'Momentum',
    params: [['n', 'Look-back (days)', 252, 20, 500]],
    text: (p) => `Invested while the return over the last ${p.n} trading days is positive; out when it is negative.`,
    make: (B, p) => { const r = change(B.c, p.n); return { enter: r.map((v) => gt(v, 0)), exit: r.map((v) => lt(v, 0)) }; },
    grid: { a: ['n', [21, 63, 126, 189, 252, 378]] },
  },
};

// Long-or-cash backtest. A decision on the close of day i is carried out at the close of day i+1,
// the same rule Paper Trading uses. Costs are charged on each buy and each sell.
export function backtest(B, sig, o = {}) {
  const { c, D } = B, n = c.length;
  const cost = o.cost ?? 0.0017, cashD = (1 + (o.cash ?? 0)) ** (1 / 252) - 1;
  const start = Math.max(1, o.start ?? 1);
  const trail = o.trail ? chandelier(B.h, B.l, c, 22, o.trail) : null;
  const eq = new Array(n).fill(null), pos = new Array(n).fill(0);
  let e = 1, inPos = false, pending = null, why = '', px0 = 0, i0 = -1, armed = true, days = 0, costs = 0;
  const trades = [];
  eq[start - 1] = 1;
  for (let i = start; i < n; i++) {
    e *= inPos ? c[i] / c[i - 1] : 1 + cashD;
    if (inPos) days++;
    if (pending === 'buy') { e *= 1 - cost; costs += cost; inPos = true; px0 = c[i]; i0 = i; }
    else if (pending === 'sell') {
      e *= 1 - cost; costs += cost; inPos = false;
      trades.push({ in: D[i0], out: D[i], pin: px0, pout: c[i], ret: (c[i] / px0) * (1 - cost) ** 2 - 1, days: i - i0, why });
      if (why !== 'rule') armed = false;
    }
    if (i < n) pending = null;
    if (!sig.enter[i]) armed = true; // after a stop, wait for a fresh signal before buying again
    {
      if (inPos) {
        why = '';
        if (sig.exit[i]) why = 'rule';
        if (o.take && c[i] >= px0 * (1 + o.take)) why = 'take-profit';
        if (trail && trail[i] != null && c[i] < trail[i]) why = 'trailing stop';
        if (o.stop && c[i] <= px0 * (1 - o.stop)) why = 'stop-loss';
        if (why) pending = 'sell';
      } else if (sig.enter[i] && armed) pending = 'buy';
    }
    eq[i] = e; pos[i] = inPos ? 1 : 0;
  }
  const open = inPos ? { in: D[i0], pin: px0, ret: c[n - 1] / px0 * (1 - cost) - 1, days: n - 1 - i0 } : null;
  const bh = c.map((v, i) => (i < start - 1 ? null : (v / c[start - 1]) * (1 - cost)));
  // pending now holds what the rule decided on the last close, to be done at the next close
  return { eq, bh, pos, trades, open, start, exposure: days / Math.max(1, n - start), costs, next: pending, nextWhy: pending === 'sell' ? why : '', stats: stats(eq.slice(start - 1), o.cash ?? 0), bhStats: stats(bh.slice(start - 1), o.cash ?? 0) };
}

export function stats(eq, rf = 0) {
  const r = [];
  for (let i = 1; i < eq.length; i++) r.push(eq[i] / eq[i - 1] - 1);
  const yrs = r.length / 252, end = eq[eq.length - 1] / eq[0];
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1));
  let peak = eq[0], dd = 0;
  for (const v of eq) { if (v > peak) peak = v; dd = Math.min(dd, v / peak - 1); }
  const rfd = (1 + rf) ** (1 / 252) - 1;
  return { total: end - 1, cagr: end ** (1 / yrs) - 1, vol: sd * Math.sqrt(252), sharpe: sd ? ((m - rfd) / sd) * Math.sqrt(252) : null, mdd: dd, years: yrs };
}

export function tradeStats(trades) {
  const w = trades.filter((t) => t.ret > 0), l = trades.filter((t) => t.ret <= 0);
  const sw = w.reduce((a, t) => a + t.ret, 0), sl = l.reduce((a, t) => a + t.ret, 0);
  return { n: trades.length, win: trades.length ? w.length / trades.length : null, avgWin: w.length ? sw / w.length : null, avgLoss: l.length ? sl / l.length : null,
    pf: sl ? sw / -sl : null, days: trades.length ? trades.reduce((a, t) => a + t.days, 0) / trades.length : null };
}
