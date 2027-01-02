// Strategy lab engine: backtests published trading strategies on daily adjusted closes, in the browser.
// Data: insights/algo/lab.json (NIFTY 100 stocks, NIFTYBEES, NIFTY 50, gold). Rules decide at a day's close and
// trade at the next day's close, paying the cost on every rupee traded. Money not invested earns a cash rate.

// ---------------------------------------------------------------- data preparation
export function prepare(L) {
  const T = L.d.length;
  const mk = (raw) => {
    const p = new Float64Array(T).fill(NaN);
    let first = -1, last = NaN;
    for (let t = 0; t < T; t++) {
      const v = raw[t];
      if (v != null && v > 0) { if (first < 0) first = t; last = v; }
      if (first >= 0) p[t] = last;            // carry the last price over missing days
    }
    // prefix sums for fast averages: prices, log returns and squared log returns
    const cp = new Float64Array(T + 1), cr = new Float64Array(T + 1), cq = new Float64Array(T + 1);
    for (let t = 0; t < T; t++) {
      const ok = t > first && first >= 0;
      const r = ok ? Math.log(p[t] / p[t - 1]) : 0;
      cp[t + 1] = cp[t] + (t >= first && first >= 0 ? p[t] : 0);
      cr[t + 1] = cr[t] + r; cq[t + 1] = cq[t] + r * r;
    }
    return { p, first: first < 0 ? T : first, cp, cr, cq };
  };
  const S = L.a.map(mk);
  const X = {}; for (const [k, v] of Object.entries(L.x)) X[k] = mk(v);
  const month = L.d.map((d) => d.slice(0, 7));
  const week = L.d.map((d) => { const x = new Date(d + 'T00:00:00Z'); const day = (x.getUTCDay() + 6) % 7; return new Date(x - day * 864e5).toISOString().slice(0, 10); });
  return { L, T, S, X, d: L.d, t: L.t, n: L.n, sec: L.sec, month, week, N: S.length, cache: new Map() };
}

// helpers on one prepared series s at day t (using data up to and including t)
const ok = (s, t, n) => t - n + 1 >= s.first && t >= 0;
export const sma = (s, t, n) => (ok(s, t, n) ? (s.cp[t + 1] - s.cp[t + 1 - n]) / n : NaN);
export const mom = (s, t, n, skip = 0) => (ok(s, t - skip, n - skip + 1) && t - n >= s.first ? s.p[t - skip] / s.p[t - n] - 1 : NaN);
export function vol(s, t, n) {
  if (!ok(s, t, n + 1)) return NaN;
  const a = s.cr[t + 1] - s.cr[t + 1 - n], b = s.cq[t + 1] - s.cq[t + 1 - n];
  return Math.sqrt(Math.max(0, (b - a * a / n) / (n - 1)) * 252);
}
function hi(s, t, n) { if (!ok(s, t, n)) return NaN; let m = -Infinity; for (let k = t - n + 1; k <= t; k++) m = Math.max(m, s.p[k]); return m; }
function lo(s, t, n) { if (!ok(s, t, n)) return NaN; let m = Infinity; for (let k = t - n + 1; k <= t; k++) m = Math.min(m, s.p[k]); return m; }
// Wilder RSI over n days, for every day of a series (cached)
function rsiArr(D, key, s, n) {
  const ck = key + ':rsi' + n; if (D.cache.has(ck)) return D.cache.get(ck);
  const out = new Float64Array(D.T).fill(NaN);
  let g = 0, l = 0;
  for (let t = s.first + 1; t < D.T; t++) {
    const ch = s.p[t] - s.p[t - 1], up = Math.max(ch, 0), dn = Math.max(-ch, 0);
    const k = t - s.first;
    if (k <= n) { g += up / n; l += dn / n; if (k === n) out[t] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
    else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out[t] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  }
  D.cache.set(ck, out); return out;
}
// exponential moving average over n days, for every day of a series (cached); starts at the first price
function emaArr(D, key, s, n) {
  const ck = key + ':ema' + n; if (D.cache.has(ck)) return D.cache.get(ck);
  const out = new Float64Array(D.T).fill(NaN), a = 2 / (n + 1);
  for (let t = s.first, e = NaN; t < D.T; t++) { e = Number.isNaN(e) ? s.p[t] : e + a * (s.p[t] - e); if (t - s.first >= n) out[t] = e; }
  D.cache.set(ck, out); return out;
}
// MACD line (fast EMA minus slow EMA) and its signal line (an EMA of the MACD line), cached
function macdArr(D, key, s, f, sl, sg) {
  const ck = `${key}:macd${f}:${sl}:${sg}`; if (D.cache.has(ck)) return D.cache.get(ck);
  const A = emaArr(D, key, s, f), B = emaArr(D, key, s, sl), m = new Float64Array(D.T).fill(NaN), g = new Float64Array(D.T).fill(NaN), a = 2 / (sg + 1);
  let e = NaN, k = 0;
  for (let t = 0; t < D.T; t++) {
    if (Number.isNaN(A[t]) || Number.isNaN(B[t])) continue;
    m[t] = A[t] - B[t]; e = Number.isNaN(e) ? m[t] : e + a * (m[t] - e); if (++k > sg) g[t] = e;
  }
  const r = { m, g }; D.cache.set(ck, r); return r;
}
const listed = (D, i, t, need = 252) => t - need >= D.S[i].first;
const lastOf = (arr, t) => t === arr.length - 1 || arr[t + 1] !== arr[t];
const topK = (scores, k, desc = true) => scores.filter((x) => Number.isFinite(x[1])).sort((a, b) => (desc ? b[1] - a[1] : a[1] - b[1])).slice(0, k).map((x) => x[0]);
const equal = (ids) => { const w = new Map(); for (const i of ids) w.set(i, 1 / ids.length); return w; };
const IDX = 'NIFTYBEES';

// ---------------------------------------------------------------- the strategies
// kind 'w': target weights on rebalance days (id -1 = NIFTY ETF, -2 = gold). kind 's': slots, entries and exits per stock.
export const STRATS = [
  { id: 'trend', group: 'Timing the index', name: 'Trend filter', short: 'Hold the NIFTY 50 ETF only while it is above its moving average.',
    how: ['Each day, compare the NIFTY 50 ETF with its average price over the last N days.', 'Above the average: hold the ETF. Below: move to cash.', 'Trade at the next close.'],
    cite: 'Faber (2007), A Quantitative Approach to Tactical Asset Allocation', kind: 'w', freq: 'D',
    params: [{ k: 'n', l: 'Average over (days)', min: 20, max: 300, step: 10, def: 200 }],
    target: (D, t, p) => { const s = D.X[IDX]; const m = sma(s, t, p.n); return Number.isFinite(m) ? new Map([[-1, s.p[t] > m ? 1 : 0]]) : null; } },
  { id: 'cross', group: 'Timing the index', name: 'Moving-average crossover', short: 'Hold the NIFTY 50 ETF while its short average is above its long average.',
    how: ['Each day, compute a short and a long moving average of the NIFTY 50 ETF.', 'Short above long ("golden cross"): hold the ETF. Short below long: cash.', 'Trade at the next close.'],
    cite: 'Brock, Lakonishok and LeBaron (1992), Simple technical trading rules and the stochastic properties of stock returns', kind: 'w', freq: 'D',
    params: [{ k: 'f', l: 'Short average (days)', min: 10, max: 100, step: 10, def: 50 }, { k: 's', l: 'Long average (days)', min: 60, max: 300, step: 20, def: 200 }],
    target: (D, t, p) => { const s = D.X[IDX]; const a = sma(s, t, p.f), b = sma(s, t, p.s); return Number.isFinite(b) && p.f < p.s ? new Map([[-1, a > b ? 1 : 0]]) : null; } },
  { id: 'donch', group: 'Timing the index', name: 'Breakout (Donchian channel)', short: 'Buy the NIFTY 50 ETF on a new N-day high, sell on a new M-day low.',
    how: ['Buy when the close is the highest of the last N days.', 'Sell when the close is the lowest of the last M days.', 'In between, keep what you hold. This is the core of the "Turtle" rules.'],
    cite: 'Donchian (1960s); Faith (2007), Way of the Turtle', kind: 'w', freq: 'D', state: true,
    params: [{ k: 'n', l: 'Buy on a high of (days)', min: 20, max: 120, step: 10, def: 55 }, { k: 'm', l: 'Sell on a low of (days)', min: 10, max: 60, step: 5, def: 20 }],
    target: (D, t, p, st) => {
      const s = D.X[IDX]; const H = hi(s, t, p.n), Lw = lo(s, t, p.m); if (!Number.isFinite(H) || !Number.isFinite(Lw)) return null;
      if (s.p[t] >= H) st.on = 1; else if (s.p[t] <= Lw) st.on = 0;
      return new Map([[-1, st.on || 0]]);
    } },
  { id: 'dual', group: 'Timing the index', name: 'Dual momentum: shares, gold or cash', short: 'Each month hold whichever of the NIFTY 50 ETF and gold rose more, if it beat cash.',
    how: ['At each month end, compare the last N months\' return of the NIFTY 50 ETF and of gold.', 'Hold the better one, but only if its return beat what cash earned over the same months.', 'Otherwise hold cash.'],
    cite: 'Antonacci (2014), Dual Momentum Investing', kind: 'w', freq: 'M',
    params: [{ k: 'n', l: 'Look back (months)', min: 1, max: 12, step: 1, def: 12 }],
    target: (D, t, p, st, o) => {
      const n = Math.round(p.n * 21), e = mom(D.X[IDX], t, n), g = mom(D.X.GOLDBEES, t, n); if (!Number.isFinite(e)) return null;
      const cash = Math.pow(1 + o.rf, n / 252) - 1, best = Number.isFinite(g) && g > e ? [-2, g] : [-1, e];
      return best[1] > cash ? new Map([[best[0], 1]]) : new Map();
    } },
  { id: 'vtgt', group: 'Timing the index', name: 'Volatility targeting', short: 'Hold more of the NIFTY 50 ETF when markets are calm and less when they swing.',
    how: ['Each day, measure how much the NIFTY 50 ETF has swung over the last N days (annual volatility).', 'Hold target ÷ measured volatility of the portfolio in the ETF, at most 100%; the rest is cash.', 'Trade only when the weight changes by more than 10 points, to save costs.'],
    cite: 'Moreira and Muir (2017), Volatility-Managed Portfolios', kind: 'w', freq: 'D', band: 0.1,
    params: [{ k: 'v', l: 'Target volatility (% a year)', min: 6, max: 24, step: 2, def: 12 }, { k: 'n', l: 'Measure over (days)', min: 10, max: 120, step: 10, def: 20 }],
    target: (D, t, p) => { const s = vol(D.X[IDX], t, p.n); return Number.isFinite(s) && s > 0 ? new Map([[-1, Math.min(1, p.v / 100 / s)]]) : null; } },
  { id: 'tom', group: 'Timing the index', name: 'Turn of the month', short: 'Hold the NIFTY 50 ETF only around the turn of each month.',
    how: ['Buy at the close a few trading days before the month ends.', 'Sell at the close a few trading days into the next month.', 'The rest of the month the money earns the cash rate.'],
    cite: 'Ariel (1987); Lakonishok and Smidt (1988), Are seasonal anomalies real?', kind: 'w', freq: 'D',
    params: [{ k: 'b', l: 'Days before month end', min: 1, max: 6, step: 1, def: 4 }, { k: 'a', l: 'Days into the new month', min: 1, max: 6, step: 1, def: 3 }],
    target: (D, t, p, st) => {
      if (!st.pos) { st.pos = new Int16Array(D.T); st.left = new Int16Array(D.T); let k = 0; for (let i = 0; i < D.T; i++) { k = i && D.month[i] !== D.month[i - 1] ? 1 : k + 1; st.pos[i] = k; } let r = 0; for (let i = D.T - 1; i >= 0; i--) { r = i === D.T - 1 || D.month[i] !== D.month[i + 1] ? 0 : r + 1; st.left[i] = r; } }
      // decided at the close of day t for the position held from the close of t + 1
      const nx = Math.min(t + 1, D.T - 1);
      const hold = st.left[nx] < p.b || st.pos[nx] < p.a;
      return new Map([[-1, hold ? 1 : 0]]);
    } },
  { id: 'macd', group: 'Timing the index', name: 'MACD crossover', short: 'Hold the NIFTY 50 ETF while its MACD line is above its signal line.',
    how: ['The MACD line is a fast exponential average of the price minus a slow one; the signal line is an exponential average of the MACD line.', 'MACD above its signal line: hold the ETF. Below: move to cash.', 'Trade at the next close. It reacts faster than a 200-day average, so it trades more often.'],
    cite: 'Appel (2005), Technical Analysis: Power Tools for Active Investors', kind: 'w', freq: 'D',
    params: [{ k: 'f', l: 'Fast average (days)', min: 5, max: 20, step: 1, def: 12 }, { k: 's', l: 'Slow average (days)', min: 20, max: 60, step: 2, def: 26 }, { k: 'g', l: 'Signal average (days)', min: 3, max: 15, step: 1, def: 9 }],
    target: (D, t, p) => { if (p.f >= p.s) return null; const s = D.X[IDX], M = macdArr(D, IDX, s, p.f, p.s, p.g); return Number.isFinite(M.g[t]) ? new Map([[-1, M.m[t] > M.g[t] ? 1 : 0]]) : null; } },
  { id: 'tsmom', group: 'Timing the index', name: 'Time-series momentum', short: 'Each month hold the NIFTY 50 ETF if it rose over the past year, and cash if it fell.',
    how: ['At each month end, look at the NIFTY 50 ETF\'s own return over the last N months.', 'If it beat what cash earned over the same months, hold the ETF for the next month.', 'If not, hold cash. This compares the index with its own past, not with other assets.'],
    cite: 'Moskowitz, Ooi and Pedersen (2012), Time Series Momentum', kind: 'w', freq: 'M',
    params: [{ k: 'n', l: 'Look back (months)', min: 1, max: 12, step: 1, def: 12 }],
    target: (D, t, p, st, o) => { const n = Math.round(p.n * 21), e = mom(D.X[IDX], t, n); if (!Number.isFinite(e)) return null; return new Map([[-1, e > Math.pow(1 + o.rf, n / 252) - 1 ? 1 : 0]]); } },
  { id: 'dip', group: 'Timing the index', name: 'Buy the dip', short: 'Buy the NIFTY 50 ETF after it falls a set amount from its high, sell when it recovers to a new high.',
    how: ['Keep money in cash until the NIFTY 50 ETF closes a set percentage below its highest close of the last N days.', 'Then buy, and hold until it closes at a new N-day high again.', 'A common retail rule, tested here because many people follow it; there is no single research paper behind it.'],
    cite: 'A widely followed retail rule; no single published source', kind: 'w', freq: 'D', state: true,
    params: [{ k: 'x', l: 'Buy after a fall of (%)', min: 3, max: 20, step: 1, def: 7 }, { k: 'n', l: 'High over (days)', min: 60, max: 252, step: 12, def: 252 }],
    target: (D, t, p, st) => {
      const s = D.X[IDX], H = hi(s, t, p.n); if (!Number.isFinite(H)) return null;
      if (!st.on && s.p[t] <= H * (1 - p.x / 100)) st.on = 1; else if (st.on && s.p[t] >= H) st.on = 0;
      return new Map([[-1, st.on || 0]]);
    } },
  { id: 'mom', group: 'Picking stocks', name: 'Momentum 12-1', short: 'Each month hold the NIFTY 100 stocks that rose most over the past year, leaving out the last month.',
    how: ['At each month end, rank the stocks by their return from N months ago to one month ago.', 'Hold the top K in equal amounts.', 'The most recent month is skipped because very short-term moves tend to reverse.'],
    cite: 'Jegadeesh and Titman (1993), Returns to Buying Winners and Selling Losers', kind: 'w', freq: 'M', stocks: true,
    params: [{ k: 'n', l: 'Look back (months)', min: 3, max: 12, step: 1, def: 12 }, { k: 'k', l: 'Stocks held', min: 5, max: 30, step: 5, def: 10 }],
    target: (D, t, p) => equal(topK(D.S.map((s, i) => [i, listed(D, i, t) ? mom(s, t, p.n * 21, 21) : NaN]), p.k)) },
  { id: 'hi52', group: 'Picking stocks', name: 'Near the 52-week high', short: 'Each month hold the stocks trading closest to their 52-week high.',
    how: ['At each month end, divide each stock\'s price by its highest price of the past year.', 'Hold the K stocks closest to their high, in equal amounts.', 'Investors are slow to push a stock through its old high, so such stocks tend to keep rising.'],
    cite: 'George and Hwang (2004), The 52-Week High and Momentum Investing', kind: 'w', freq: 'M', stocks: true,
    params: [{ k: 'k', l: 'Stocks held', min: 5, max: 30, step: 5, def: 10 }, { k: 'n', l: 'High over (days)', min: 120, max: 252, step: 22, def: 252 }],
    target: (D, t, p) => equal(topK(D.S.map((s, i) => [i, listed(D, i, t) ? s.p[t] / hi(s, t, p.n) : NaN]), p.k)) },
  { id: 'lowvol', group: 'Picking stocks', name: 'Low volatility', short: 'Each month hold the stocks whose prices swung least over the past months.',
    how: ['At each month end, measure each stock\'s volatility over the last N months.', 'Hold the K calmest stocks in equal amounts.', 'Calm stocks have often earned about as much as jumpy ones with much smaller falls.'],
    cite: 'Blitz and van Vliet (2007), The Volatility Effect; Baker, Bradley and Wurgler (2011)', kind: 'w', freq: 'M', stocks: true,
    params: [{ k: 'n', l: 'Measure over (months)', min: 3, max: 12, step: 1, def: 12 }, { k: 'k', l: 'Stocks held', min: 5, max: 30, step: 5, def: 15 }],
    target: (D, t, p) => equal(topK(D.S.map((s, i) => [i, listed(D, i, t) ? vol(s, t, p.n * 21) : NaN]), p.k, false)) },
  { id: 'momvol', group: 'Picking stocks', name: 'Momentum and low volatility', short: 'Each month hold stocks that rank well on both past return and calmness.',
    how: ['At each month end, rank every stock on its 12-1 return (higher is better) and its 1-year volatility (lower is better).', 'Add the two ranks and hold the K best.', 'Combining two ideas spreads the bets over two different effects.'],
    cite: 'Asness, Moskowitz and Pedersen (2013); Blitz and van Vliet (2007)', kind: 'w', freq: 'M', stocks: true,
    params: [{ k: 'k', l: 'Stocks held', min: 5, max: 30, step: 5, def: 15 }, { k: 'w', l: 'Weight on momentum (%)', min: 0, max: 100, step: 25, def: 50 }],
    target: (D, t, p) => {
      const m = D.S.map((s, i) => [i, listed(D, i, t) ? mom(s, t, 252, 21) : NaN, listed(D, i, t) ? vol(s, t, 252) : NaN]).filter((x) => Number.isFinite(x[1]) && Number.isFinite(x[2]));
      const rk = (arr, j, desc) => { const o = [...arr].sort((a, b) => (desc ? b[j] - a[j] : a[j] - b[j])); const r = new Map(); o.forEach((x, q) => r.set(x[0], q)); return r; };
      const a = rk(m, 1, true), b = rk(m, 2, false), w = p.w / 100;
      return equal(topK(m.map((x) => [x[0], -(w * a.get(x[0]) + (1 - w) * b.get(x[0]))]), p.k));
    } },
  { id: 'secrot', group: 'Picking stocks', name: 'Sector rotation', short: 'Each month hold the stocks of the sectors that rose most over the past months.',
    how: ['At each month end, give every sector the average return of its NIFTY 100 stocks over the last N months.', 'Pick the S best sectors and hold all their stocks, with each sector getting an equal share of the money.', 'Whole industries tend to keep leading for a while, because news about demand and costs reaches prices slowly.'],
    cite: 'Moskowitz and Grinblatt (1999), Do Industries Explain Momentum?', kind: 'w', freq: 'M', stocks: true,
    params: [{ k: 'n', l: 'Look back (months)', min: 1, max: 12, step: 1, def: 6 }, { k: 'k', l: 'Sectors held', min: 1, max: 6, step: 1, def: 3 }],
    target: (D, t, p) => {
      const by = new Map();
      D.S.forEach((s, i) => { if (!listed(D, i, t)) return; const r = mom(s, t, p.n * 21); if (!Number.isFinite(r)) return; const k = D.sec[i] || 'Other'; if (!by.has(k)) by.set(k, []); by.get(k).push([i, r]); });
      const secs = [...by.entries()].filter(([, v]) => v.length >= 2).map(([k, v]) => [k, v.reduce((a, x) => a + x[1], 0) / v.length]).sort((a, b) => b[1] - a[1]).slice(0, p.k);
      const w = new Map(); for (const [k] of secs) { const v = by.get(k); for (const [i] of v) w.set(i, 1 / secs.length / v.length); }
      return w;
    } },
  { id: 'rev', group: 'Picking stocks', name: 'Short-term reversal', short: 'Each week hold the stocks that fell most over the past few days.',
    how: ['At each week end, rank the stocks by their return over the last N trading days.', 'Hold the K biggest losers in equal amounts for a week.', 'Very short-term falls often bounce back, but the weekly trading is expensive.'],
    cite: 'Jegadeesh (1990); Lehmann (1990), Fads, Martingales, and Market Efficiency', kind: 'w', freq: 'W', stocks: true,
    params: [{ k: 'n', l: 'Look back (days)', min: 3, max: 20, step: 1, def: 5 }, { k: 'k', l: 'Stocks held', min: 5, max: 30, step: 5, def: 10 }],
    target: (D, t, p) => equal(topK(D.S.map((s, i) => [i, listed(D, i, t, 60) ? mom(s, t, p.n) : NaN]), p.k, false)) },
  { id: 'rsi2', group: 'Rules for each stock', name: 'RSI(2) pullback in an uptrend', short: 'Buy a rising stock after a sharp two-day dip, sell when it bounces above its 5-day average.',
    how: ['A stock qualifies when it is above its 200-day average (an uptrend).', 'Buy when its 2-day RSI falls below the entry level (a sharp dip).', 'Sell when the close rises above its 5-day average. Up to K stocks are held, each with an equal share.'],
    cite: 'Connors and Alvarez (2009), Short Term Trading Strategies That Work', kind: 's', stocks: true,
    params: [{ k: 'e', l: 'Buy when RSI(2) is below', min: 2, max: 20, step: 1, def: 10 }, { k: 'k', l: 'Most stocks held', min: 3, max: 20, step: 1, def: 10 }],
    rule: (D, i, t, p, held) => {
      const s = D.S[i], r = rsiArr(D, i, s, 2);
      if (held) return s.p[t] > sma(s, t, 5) ? 'exit' : null;
      const m = sma(s, t, 200); return Number.isFinite(m) && s.p[t] > m && r[t] < p.e ? r[t] : null;
    } },
  { id: 'boll', group: 'Rules for each stock', name: 'Bollinger band reversion', short: 'Buy a stock that closes below its lower Bollinger band in an uptrend, sell at the middle band.',
    how: ['The bands are the N-day average plus and minus k standard deviations.', 'Buy a stock above its 200-day average when it closes below the lower band.', 'Sell when it closes above the middle band (the N-day average). Up to 10 stocks, equal shares.'],
    cite: 'Bollinger (2001), Bollinger on Bollinger Bands', kind: 's', stocks: true, slots: 10,
    params: [{ k: 'n', l: 'Average over (days)', min: 10, max: 40, step: 5, def: 20 }, { k: 'z', l: 'Band width (standard deviations)', min: 1, max: 3, step: 0.5, def: 2 }],
    rule: (D, i, t, p, held) => {
      const s = D.S[i], m = sma(s, t, p.n); if (!Number.isFinite(m)) return null;
      if (held) return s.p[t] > m ? 'exit' : null;
      let q = 0; for (let k = t - p.n + 1; k <= t; k++) q += (s.p[k] - m) ** 2;
      const sd = Math.sqrt(q / p.n), m200 = sma(s, t, 200);
      return Number.isFinite(m200) && s.p[t] > m200 && s.p[t] < m - p.z * sd ? (s.p[t] - m) / sd : null;
    } },
  { id: 'pairs', group: 'Market neutral', name: 'Pairs trading', short: 'Buy the cheaper and short the dearer of two stocks that usually move together, until they meet again.',
    how: ['Every six months, find the pairs of stocks in the same sector whose prices moved most closely over the past year.', 'When a pair drifts apart by more than k times its usual gap, buy the one that fell behind and short the one ahead.', 'Close both when the prices meet again, or when the six months end. Shorting a stock overnight in India needs its futures.'],
    cite: 'Gatev, Goetzmann and Rouwenhorst (2006), Pairs Trading: Performance of a Relative-Value Arbitrage Rule', kind: 'w', freq: 'D', stocks: true, state: true, band: 0.001,
    params: [{ k: 'z', l: 'Open at a gap of (standard deviations)', min: 1, max: 3, step: 0.5, def: 2 }, { k: 'np', l: 'Pairs traded', min: 3, max: 20, step: 1, def: 10 }],
    target: (D, t, p, st) => pairsTarget(D, t, p, st) },
];
export const BENCH = [
  { id: 'bh', name: 'Buy and hold NIFTY 50 ETF', kind: 'w', freq: 'D', params: [], target: () => new Map([[-1, 1]]) },
  { id: 'ew', name: 'Equal-weight NIFTY 100', kind: 'w', freq: 'M', params: [], stocks: true, target: (D, t) => equal(D.S.map((s, i) => i).filter((i) => listed(D, i, t, 1))) },
];
export const defaults = (S) => Object.fromEntries(S.params.map((x) => [x.k, x.def]));

function pairsTarget(D, t, p, st) {
  const FORM = 252, TRADE = 126;
  if (t < FORM + D.S.reduce((m, s) => Math.min(m, s.first), D.T)) return null;
  if (st.ps == null || t - st.ps >= TRADE) {
    // formation: normalised prices over the last year, pairs in the same sector with the smallest squared distance
    const ids = D.S.map((s, i) => i).filter((i) => listed(D, i, t, FORM));
    const norm = new Map(ids.map((i) => { const s = D.S[i], b = s.p[t - FORM + 1]; const a = new Float64Array(FORM); for (let k = 0; k < FORM; k++) a[k] = s.p[t - FORM + 1 + k] / b; return [i, a]; }));
    const cand = [];
    for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
      const i = ids[x], j = ids[y]; if (!D.sec[i] || D.sec[i] !== D.sec[j]) continue;
      const a = norm.get(i), b = norm.get(j); let ss = 0, s1 = 0, s2 = 0;
      for (let k = 0; k < FORM; k++) { const g = a[k] - b[k]; ss += g * g; s1 += g; s2 += g * g; }
      cand.push([i, j, ss, Math.sqrt(Math.max(1e-12, s2 / FORM - (s1 / FORM) ** 2))]);
    }
    cand.sort((a, b) => a[2] - b[2]);
    const used = new Set(), pairs = [];
    for (const c of cand) { if (used.has(c[0]) || used.has(c[1])) continue; pairs.push({ i: c[0], j: c[1], sd: c[3], side: 0 }); used.add(c[0]); used.add(c[1]); if (pairs.length >= p.np) break; }
    st.ps = t; st.pp = pairs; st.pb = new Map(pairs.flatMap((q) => [[q.i, D.S[q.i].p[t]], [q.j, D.S[q.j].p[t]]]));
  }
  const w = new Map();
  for (const q of st.pp) {
    const gi = D.S[q.i].p[t] / st.pb.get(q.i), gj = D.S[q.j].p[t] / st.pb.get(q.j), gap = (gi - gj) / q.sd;
    if (q.side === 0) { if (gap > p.z) q.side = -1; else if (gap < -p.z) q.side = 1; }
    else if ((q.side === -1 && gap <= 0) || (q.side === 1 && gap >= 0)) q.side = 0;
    if (q.side) { const a = q.side / st.pp.length; w.set(q.i, (w.get(q.i) || 0) + a); w.set(q.j, (w.get(q.j) || 0) - a); }
  }
  if (t - st.ps === TRADE - 1) return new Map(); // close everything at the end of the trading period
  return w;
}

// ---------------------------------------------------------------- the simulator
// o: { cost (one side, fraction), rf (cash rate a year), start (date), trendFilter, volTarget (fraction or 0) }
export function run(D, S, p, o) {
  const T = D.T, rfd = Math.pow(1 + o.rf, 1 / 252) - 1;
  const t0 = Math.max(1, D.d.findIndex((d) => d >= (o.start || '2015-01-01')));
  const asset = (id) => (id === -1 ? D.X[IDX] : id === -2 ? D.X.GOLDBEES : D.S[id]);
  const ret = (id, t) => { const s = asset(id); return t > s.first ? s.p[t] / s.p[t - 1] - 1 : 0; };
  let w = new Map(), eq = 1, pending = null;
  const E = new Float64Array(T).fill(NaN), R = new Float64Array(T).fill(NaN), G = new Float64Array(T).fill(0);
  let turn = 0, costSum = 0, nTrades = 0;
  const trades = [], open = new Map(); // open: stock -> day of the entry decision
  const st = {};
  const slots = S.kind === 's' ? (p.k || S.slots || 10) : 0;
  const nifty = D.X[IDX];
  const TE = o.end ? Math.min(o.end, T) : T;
  for (let t = t0; t < TE; t++) {
    // 1. the day's return on what is held
    let r = 0, inv = 0;
    for (const [id, x] of w) { const ri = ret(id, t); r += x * ri; inv += x; }
    r += (1 - inv) * rfd;
    // holdings drift with prices
    const nw = new Map(); for (const [id, x] of w) nw.set(id, x * (1 + ret(id, t)) / (1 + r));
    w = nw; eq *= 1 + r;
    // 2. orders decided yesterday are filled at today's close
    if (pending) {
      let tv = 0; const ids = new Set([...w.keys(), ...pending.keys()]);
      for (const id of ids) tv += Math.abs((pending.get(id) || 0) - (w.get(id) || 0));
      const c = tv * o.cost; eq *= 1 - c; turn += tv; costSum += c; if (tv > 1e-9) nTrades++;
      w = new Map([...pending].filter(([, x]) => Math.abs(x) > 1e-9));
      pending = null;
    }
    E[t] = eq; R[t] = t === t0 ? 0 : r; G[t] = [...w.values()].reduce((a, x) => a + Math.abs(x), 0);
    // 3. the rule decides at today's close
    let changed = false;
    if (S.kind === 'w') {
      const due = S.freq === 'D' || (S.freq === 'M' && lastOf(D.month, t)) || (S.freq === 'W' && lastOf(D.week, t));
      if (due) { const x = S.target(D, t, p, st, o); if (x) { st.base = x; changed = true; } }
    } else {
      // slots: exits for held stocks, then the best new entries into free slots
      st.held = st.held || new Set();
      const nx = Math.min(t + 1, T - 1);
      for (const id of [...st.held]) if (S.rule(D, id, t, p, true) === 'exit') {
        st.held.delete(id); changed = true;
        const op = open.get(id); if (op) { trades.push({ i: id, d0: D.d[op], d1: D.d[nx], n: nx - op - 1, r: asset(id).p[nx] / asset(id).p[Math.min(op + 1, T - 1)] - 1 }); open.delete(id); }
      }
      const free = slots - st.held.size;
      if (free > 0) {
        const c = []; for (let i = 0; i < D.N; i++) if (!st.held.has(i) && listed(D, i, t, 200)) { const v = S.rule(D, i, t, p, false); if (v != null && Number.isFinite(v)) c.push([i, v]); }
        c.sort((a, b) => a[1] - b[1]);
        for (const [i] of c.slice(0, free)) { st.held.add(i); open.set(i, t); changed = true; }
      }
      if (changed) st.base = new Map([...st.held].map((i) => [i, 1 / slots]));
    }
    // risk overlays for stock strategies, checked every day: the index trend filter and a volatility target
    let k = 1;
    if (S.stocks && (o.trendFilter || o.volTarget)) {
      if (o.trendFilter) { const m = sma(nifty, t, 200); if (Number.isFinite(m) && nifty.p[t] < m) k = 0; }
      if (o.volTarget) { const v = vol(nifty, t, 20); if (Number.isFinite(v) && v > 0) k *= Math.min(1, o.volTarget / v); }
    }
    if (st.base && (changed || Math.abs(k - (st.k ?? 1)) > 0.05)) {
      st.k = k;
      const target = new Map(); for (const [id, y] of st.base) target.set(id, y * k);
      // skip tiny changes (band), so daily rules do not trade every day
      let diff = 0; const ids = new Set([...w.keys(), ...target.keys()]);
      for (const id of ids) diff += Math.abs((target.get(id) || 0) - (w.get(id) || 0));
      if (diff > (S.band ?? 0.02) || S.kind === 's') pending = target;
    }
  }
  for (const [id, op] of open) trades.push({ i: id, d0: D.d[op], d1: null, n: T - 2 - op, r: asset(id).p[T - 1] / asset(id).p[Math.min(op + 1, T - 1)] - 1 });
  return { E, R, G, t0, rf: o.rf, turn, costSum, nTrades, trades, holds: w, years: (T - t0) / 252 };
}

// ---------------------------------------------------------------- statistics
export function stats(D, res, from, to, bench) {
  const a = Math.max(res.t0 + 1, D.d.findIndex((d) => d >= from)), bi = D.d.findIndex((d) => d > to);
  const b = bi < 0 ? D.T - 1 : bi - 1;
  if (a < 1 || b - a < 40) return null;
  const n = b - a + 1, r = res.R.subarray(a, b + 1);
  let s = 0, q = 0, dn = 0, peak = -Infinity, mdd = 0, eq = 1, gross = 0;
  for (let k = 0; k < n; k++) { s += r[k]; q += r[k] * r[k]; if (r[k] < 0) dn += r[k] * r[k]; eq *= 1 + r[k]; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); gross += res.G[a + k]; }
  const mean = s / n, sd = Math.sqrt(Math.max(0, q / n - mean * mean)), yrs = n / 252;
  const cagr = Math.pow(eq, 1 / yrs) - 1, volA = sd * Math.sqrt(252), rfD = Math.pow(1 + res.rf, 1 / 252) - 1;
  const out = { cagr, vol: volA, sharpe: volA > 0 ? ((mean - rfD) * 252) / volA : 0, sortino: dn > 0 ? ((mean - rfD) * 252) / (Math.sqrt(dn / n) * Math.sqrt(252)) : 0, mdd, calmar: mdd < 0 ? cagr / -mdd : 0, exposure: gross / n, years: yrs };
  if (bench) {
    const br = bench.R.subarray(a, b + 1); let mb = 0; for (let k = 0; k < n; k++) mb += br[k]; mb /= n;
    let cov = 0, vb = 0; for (let k = 0; k < n; k++) { cov += (r[k] - mean) * (br[k] - mb); vb += (br[k] - mb) ** 2; }
    const beta = vb > 0 ? cov / vb : 0, alphaD = (mean - rfD) - beta * (mb - rfD);
    let se = 0; for (let k = 0; k < n; k++) { const e = (r[k] - rfD) - alphaD - beta * (br[k] - rfD); se += e * e; }
    const seA = Math.sqrt(se / (n - 2) / n);
    Object.assign(out, { beta, alpha: alphaD * 252, alphaT: seA > 0 ? alphaD / seA : 0 });
  }
  return out;
}
export function yearly(D, res) {
  const out = {}; let y = null, eq = 1;
  for (let t = res.t0 + 1; t < D.T; t++) { const yy = D.d[t].slice(0, 4); if (yy !== y) { if (y) out[y] = eq - 1; y = yy; eq = 1; } eq *= 1 + res.R[t]; }
  if (y) out[y] = eq - 1; return out;
}
export function drawdown(res) { const out = new Float64Array(res.E.length).fill(NaN); let pk = -Infinity; for (let t = res.t0; t < res.E.length; t++) { pk = Math.max(pk, res.E[t]); out[t] = res.E[t] / pk - 1; } return out; }
export const turnoverYr = (res) => res.turn / 2 / res.years;
export const costYr = (res) => res.costSum / res.years;

// Walk-forward choice of parameters: each calendar year uses the grid point with the best Sharpe over the previous
// `look` years (from separate full runs), so no year is judged with parameters chosen on its own data.
export function walkForward(D, runs, look = 3) {
  const yearsAll = [...new Set(D.d.map((d) => d.slice(0, 4)))];
  const R = new Float64Array(D.T).fill(NaN); const picks = [];
  const sh = (res, a, b) => { let s = 0, q = 0, n = 0; for (let t = a; t <= b; t++) { const r = res.R[t]; if (!Number.isFinite(r)) continue; s += r; q += r * r; n++; } if (n < 120) return NaN; const m = s / n; return m / Math.sqrt(Math.max(1e-12, q / n - m * m)); };
  let t0 = null;
  for (const y of yearsAll) {
    const a = D.d.findIndex((d) => d.startsWith(y)); let b = D.d.findIndex((d) => d > y + '-12-31'); b = b < 0 ? D.T - 1 : b - 1;
    const la = D.d.findIndex((d) => d >= String(+y - look) + '-01-01'), lb = a - 1;
    if (la < 0 || lb - la < 252 * look * 0.8) continue;
    let best = null, bs = -Infinity; for (const x of runs) { const v = sh(x.res, la, lb); if (v > bs) { bs = v; best = x; } }
    if (!best) continue;
    if (t0 == null) t0 = a;
    for (let t = a; t <= b; t++) R[t] = best.res.R[t];
    picks.push({ y, p: best.p });
  }
  const E = new Float64Array(D.T).fill(NaN); let eq = 1;
  if (t0 != null) for (let t = t0; t < D.T; t++) { eq *= 1 + (R[t] || 0); E[t] = eq; }
  return { R, E, t0: t0 ?? D.T, rf: runs[0].res.rf, picks, G: new Float64Array(D.T).fill(1), years: t0 != null ? (D.T - t0) / 252 : 0, turn: 0, costSum: 0 };
}

// ---------------------------------------------------------------- tests for luck
// Standard normal distribution function and its inverse (Acklam's rational approximation, error below 1e-9).
export function ncdf(x) { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989422804 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; }
export function ninv(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const q = Math.min(p, 1 - p);
  let x;
  if (q < 0.02425) { const u = Math.sqrt(-2 * Math.log(q)); x = (((((c[0] * u + c[1]) * u + c[2]) * u + c[3]) * u + c[4]) * u + c[5]) / ((((d[0] * u + d[1]) * u + d[2]) * u + d[3]) * u + 1); return p < 0.5 ? x : -x; } // x is the lower-tail value, so the upper tail is its mirror
  const u = p - 0.5, r = u * u;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * u / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
// daily excess returns of a result between two dates
export function excess(D, res, from, to = '2099') {
  const a = Math.max(res.t0 + 1, D.d.findIndex((d) => d >= from)); let b = D.d.findIndex((d) => d > to); b = b < 0 ? D.T - 1 : b - 1;
  const rfD = Math.pow(1 + res.rf, 1 / 252) - 1, out = [];
  for (let t = a; t <= b; t++) if (Number.isFinite(res.R[t])) out.push(res.R[t] - rfD);
  return out;
}
export function moments(x) {
  const n = x.length; let m = 0; for (const v of x) m += v; m /= n;
  let m2 = 0, m3 = 0, m4 = 0; for (const v of x) { const e = v - m; m2 += e * e; m3 += e ** 3; m4 += e ** 4; }
  m2 /= n; m3 /= n; m4 /= n; const sd = Math.sqrt(m2);
  return { n, mean: m, sd, sr: sd > 0 ? m / sd : 0, skew: sd > 0 ? m3 / sd ** 3 : 0, kurt: sd > 0 ? m4 / m2 ** 2 : 3 };
}
// Probabilistic Sharpe ratio (Bailey and Lopez de Prado 2012): chance that the true daily Sharpe ratio is above sr0.
export function psr(mo, sr0 = 0) { const v = 1 - mo.skew * mo.sr + ((mo.kurt - 1) / 4) * mo.sr * mo.sr; return ncdf(((mo.sr - sr0) * Math.sqrt(mo.n - 1)) / Math.sqrt(Math.max(v, 1e-9))); }
// Deflated Sharpe ratio (Bailey and Lopez de Prado 2014): sr0 is the best daily Sharpe ratio expected by luck alone
// among N tries whose Sharpe ratios vary with variance varSR.
export function luckySR(varSR, N) { const g = 0.5772156649; return N < 2 ? 0 : Math.sqrt(varSR) * ((1 - g) * ninv(1 - 1 / N) + g * ninv(1 - 1 / (N * Math.E))); }

// Blend of several results, put back to equal weights at each month end (weights drift with returns in between).
export function blend(D, list) {
  const T = D.T, t0 = Math.max(...list.map((r) => r.t0)), R = new Float64Array(T).fill(NaN), E = new Float64Array(T).fill(NaN);
  let w = list.map(() => 1 / list.length), eq = 1;
  for (let t = t0; t < T; t++) {
    let r = 0; list.forEach((x, i) => { r += w[i] * (t === t0 ? 0 : x.R[t] || 0); });
    if (t > t0) { w = list.map((x, i) => (w[i] * (1 + (x.R[t] || 0))) / (1 + r)); }
    eq *= 1 + r; R[t] = r; E[t] = eq;
    if (lastOf(D.month, t)) w = list.map(() => 1 / list.length);
  }
  return { R, E, t0, rf: list[0].rf, G: new Float64Array(T).fill(1), years: (T - t0) / 252, turn: 0, costSum: list.reduce((a, x) => a + x.costSum, 0) / list.length };
}
export function corr(a, b, t0) {
  let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let t = t0; t < a.length; t++) { const x = a[t], y = b[t]; if (!Number.isFinite(x) || !Number.isFinite(y)) continue; n++; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; }
  const cv = sab / n - (sa / n) * (sb / n), va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
  return va > 0 && vb > 0 ? cv / Math.sqrt(va * vb) : 0;
}
