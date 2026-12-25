// Full performance and risk metrics for a daily return series against a benchmark.
// Used by Portfolio Lab (Performance tab) and the downloadable portfolio report.
// r, rb: daily simple returns of the same days; dates: length r.length + 1 (dates[i + 1] is the day of r[i]).
import { mean, std, quantile, normInv } from './math.js';
import { RF } from './pengine.js';

const prod = (a) => a.reduce((x, y) => x * (1 + y), 1) - 1;
const ann = (tot, days) => (days > 0 ? Math.pow(1 + tot, 252 / days) - 1 : null);
const skew = (a) => { const m = mean(a), s = std(a); return a.reduce((x, y) => x + ((y - m) / s) ** 3, 0) / a.length; };
const exKurt = (a) => { const m = mean(a), s = std(a); return a.reduce((x, y) => x + ((y - m) / s) ** 4, 0) / a.length - 3; };
const ncdf = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };

// Monthly returns from daily ones: [['2024-01', r], ...]
export function monthly(dates, r) {
  const m = new Map();
  r.forEach((x, i) => { const k = dates[i + 1].slice(0, 7); m.set(k, (m.get(k) ?? 1) * (1 + x)); });
  return [...m].map(([k, v]) => [k, v - 1]);
}

// Drawdown episodes: the worst ones with peak, trough and recovery dates.
export function episodes(dates, r, top = 5) {
  let v = 1, peak = 1, pi = 0;
  const dd = [0]; const out = [];
  let cur = null;
  r.forEach((x, i) => {
    v *= 1 + x;
    const t = i + 1;
    if (v >= peak) {
      if (cur) { cur.rec = t; out.push(cur); cur = null; }
      peak = v; pi = t;
    } else {
      const d = v / peak - 1;
      if (!cur) cur = { peak: pi, trough: t, depth: d, rec: null };
      if (d < cur.depth) { cur.depth = d; cur.trough = t; }
    }
    dd.push(v / peak - 1);
  });
  if (cur) out.push(cur);
  return { dd, list: out.sort((a, b) => a.depth - b.depth).slice(0, top).map((e) => ({ depth: e.depth, peak: dates[e.peak], trough: dates[e.trough], rec: e.rec == null ? null : dates[e.rec], fall: e.trough - e.peak, back: e.rec == null ? null : e.rec - e.trough, total: e.rec == null ? dates.length - 1 - e.peak : e.rec - e.peak })) };
}

// Every metric for one series. rb may be null (then the relative block is skipped).
export function full(r, rb, dates) {
  const n = r.length, yrs = n / 252, rfD = RF / 252;
  const tot = prod(r), cagr = ann(tot, n);
  const am = mean(r) * 252, sd = std(r), vol = sd * Math.sqrt(252);
  const logm = mean(r.map((x) => Math.log(1 + x))) * 252;
  const downMar = Math.sqrt(r.reduce((a, x) => a + Math.min(0, x - rfD) ** 2, 0) / n) * Math.sqrt(252);
  const down0 = Math.sqrt(r.reduce((a, x) => a + Math.min(0, x) ** 2, 0) / n) * Math.sqrt(252);
  const up0 = Math.sqrt(r.reduce((a, x) => a + Math.max(0, x) ** 2, 0) / n) * Math.sqrt(252);
  const E = episodes(dates, r, 5), dd = E.dd;
  const mdd = Math.min(...dd);
  const cur = dd[dd.length - 1];
  const ulcer = Math.sqrt(dd.reduce((a, x) => a + x * x, 0) / dd.length);
  const pain = -mean(dd);
  const s = Float64Array.from(r).sort();
  const q = (p) => quantile(s, p);
  const tail = (lim) => { const t = r.filter((x) => x <= lim); return t.length ? -mean(t) : -lim; };
  const v95 = -q(0.05), v99 = -q(0.01);
  const sk = skew(r), ku = exKurt(r);
  const z = normInv(0.01);
  const zcf = z + (z * z - 1) * sk / 6 + (z ** 3 - 3 * z) * ku / 24 - (2 * z ** 3 - 5 * z) * sk * sk / 36;
  const cfVar = -(mean(r) + zcf * sd);
  const gains = r.filter((x) => x > 0), losses = r.filter((x) => x < 0);
  const M = monthly(dates, r).map((x) => x[1]);
  const Y = (() => { const m = new Map(); r.forEach((x, i) => { const y = dates[i + 1].slice(0, 4); m.set(y, (m.get(y) ?? 1) * (1 + x)); }); return [...m.values()].map((v) => v - 1); })();
  const sr = (am - RF) / vol;
  // probabilistic Sharpe ratio (Bailey and Lopez de Prado 2012): chance that the true Sharpe ratio is above zero
  const srd = (mean(r) - rfD) / sd;
  const psr = ncdf(srd * Math.sqrt(n - 1) / Math.sqrt(Math.max(1 - sk * srd + (ku + 2) / 4 * srd * srd, 1e-9)));
  const omUp = r.reduce((a, x) => a + Math.max(0, x - rfD), 0), omDn = r.reduce((a, x) => a + Math.max(0, rfD - x), 0);
  const trail = (k) => (n >= k ? prod(r.slice(n - k)) : null);
  const lastY = dates[dates.length - 1].slice(0, 4);
  const ytdIdx = dates.findIndex((d) => d.slice(0, 4) === lastY);
  const ytd = ytdIdx > 0 ? prod(r.slice(ytdIdx - 1)) : null;
  const roll = []; for (let e = 252; e <= n; e += 5) roll.push(prod(r.slice(e - 252, e)));
  const out = {
    n, yrs, start: dates[0], end: dates[dates.length - 1],
    // returns
    tot, cagr, am, logm, excess: cagr - RF,
    t1m: trail(21), t3m: trail(63), t6m: trail(126), ytd, t1y: trail(252), t3y: n >= 756 ? ann(trail(756), 756) : null, t5y: n >= 1260 ? ann(trail(1260), 1260) : null,
    bestD: s[s.length - 1], worstD: s[0], bestM: Math.max(...M), worstM: Math.min(...M), bestY: Y.length ? Math.max(...Y) : null, worstY: Y.length ? Math.min(...Y) : null,
    posD: gains.length / n, posM: M.filter((x) => x > 0).length / M.length, avgUpM: mean(M.filter((x) => x > 0)) || 0, avgDnM: mean(M.filter((x) => x < 0)) || 0,
    winLoss: losses.length ? mean(gains) / -mean(losses) : null,
    roll1yMin: roll.length ? Math.min(...roll) : null, roll1yMed: roll.length ? quantile(Float64Array.from(roll).sort(), 0.5) : null, roll1yMax: roll.length ? Math.max(...roll) : null,
    roll1yNeg: roll.length ? roll.filter((x) => x < 0).length / roll.length : null,
    // risk
    vol, sdD: sd, down: downMar, down0, up0, mdd, cur, ulcer, pain, ddList: E.list,
    mddDays: E.list.length ? E.list[0].total : 0, mddRec: E.list.length ? E.list[0].rec : null,
    v95, v99, es95: tail(-v95), es99: tail(-v99), cfVar, skew: sk, kurt: ku,
    tailRatio: q(0.95) / -q(0.05),
    // risk-adjusted
    sharpe: sr, sortino: (am - RF) / downMar, calmar: mdd < 0 ? cagr / -mdd : null, martin: ulcer > 0 ? (cagr - RF) / ulcer : null, painR: pain > 0 ? (cagr - RF) / pain : null,
    omega: omDn > 0 ? omUp / omDn : null, gainPain: losses.length ? r.reduce((a, x) => a + x, 0) / -losses.reduce((a, x) => a + x, 0) : null, psr,
  };
  if (rb) {
    const mb = mean(rb), mr = mean(r);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (rb[i] - mb) * (r[i] - mr); sxx += (rb[i] - mb) ** 2; syy += (r[i] - mr) ** 2; }
    const beta = sxy / sxx, a = mr - beta * mb;
    let sse = 0; for (let i = 0; i < n; i++) { const e = r[i] - a - beta * rb[i]; sse += e * e; }
    const seA = Math.sqrt(sse / (n - 2) * (1 / n + mb * mb / sxx));
    const act = r.map((x, i) => x - rb[i]);
    const te = std(act) * Math.sqrt(252);
    const btot = prod(rb), bcagr = ann(btot, n), bvol = std(rb) * Math.sqrt(252), bsr = (mean(rb) * 252 - RF) / bvol;
    // Jensen's alpha on excess returns (CAPM)
    const ex = r.map((x) => x - rfD), exb = rb.map((x) => x - rfD), me = mean(ex), meb = mean(exb);
    let jxy = 0, jxx = 0; for (let i = 0; i < n; i++) { jxy += (exb[i] - meb) * (ex[i] - me); jxx += (exb[i] - meb) ** 2; }
    const jb = jxy / jxx, ja = (me - jb * meb) * 252;
    const Mb = monthly(dates, rb).map((x) => x[1]);
    const upI = Mb.map((x, i) => (x > 0 ? i : -1)).filter((i) => i >= 0), dnI = Mb.map((x, i) => (x < 0 ? i : -1)).filter((i) => i >= 0);
    const geo = (arr) => Math.pow(arr.reduce((x, y) => x * (1 + y), 1), 1 / Math.max(arr.length, 1)) - 1;
    const upCap = upI.length ? geo(upI.map((i) => M[i])) / geo(upI.map((i) => Mb[i])) : null;
    const dnCap = dnI.length ? geo(dnI.map((i) => M[i])) / geo(dnI.map((i) => Mb[i])) : null;
    Object.assign(out, {
      btot, bcagr, bvol, bsharpe: bsr, active: cagr - bcagr,
      beta, corr: sxy / Math.sqrt(sxx * syy), r2: (sxy * sxy) / (sxx * syy), alpha: a * 252, alphaT: a / seA, jensen: ja,
      te, ir: (mean(act) * 252) / te, treynor: (am - RF) / beta, m2: RF + sr * bvol, m2x: RF + sr * bvol - (mean(rb) * 252),
      upCap, dnCap, batting: M.filter((x, i) => x > Mb[i]).length / M.length,
      bt1y: n >= 252 ? prod(rb.slice(n - 252)) : null,
      roll1yBeat: (() => { let w = 0, k = 0; for (let e = 252; e <= n; e += 5) { k++; if (prod(r.slice(e - 252, e)) > prod(rb.slice(e - 252, e))) w++; } return k ? w / k : null; })(),
    });
  }
  return out;
}

// Rows for a metrics table: [group, label, key, format, explanation]. format: p (percent), s (signed %), x (number), d (days), r (ratio).
export const ROWS = [
  ['Returns', 'Total return', 'tot', 's', 'Growth over the whole window'],
  ['Returns', 'CAGR (compound annual growth rate)', 'cagr', 's', 'Yearly rate that compounds to the total return'],
  ['Returns', 'Arithmetic mean return, annualised', 'am', 's', 'Average daily return x 252'],
  ['Returns', 'Log return, annualised', 'logm', 's', 'Average daily log return x 252'],
  ['Returns', 'CAGR above the risk-free rate', 'excess', 's', `CAGR minus ${(RF * 100).toFixed(1)}%`],
  ['Returns', 'Last 1 month', 't1m', 's', '21 trading days'],
  ['Returns', 'Last 3 months', 't3m', 's', '63 trading days'],
  ['Returns', 'Last 6 months', 't6m', 's', '126 trading days'],
  ['Returns', 'Year to date', 'ytd', 's', 'Since the last close of the previous year'],
  ['Returns', 'Last 1 year', 't1y', 's', '252 trading days'],
  ['Returns', 'Last 3 years, a year', 't3y', 's', 'Annualised'],
  ['Returns', 'Last 5 years, a year', 't5y', 's', 'Annualised'],
  ['Returns', 'Best day', 'bestD', 's', ''],
  ['Returns', 'Worst day', 'worstD', 's', ''],
  ['Returns', 'Best month', 'bestM', 's', 'Calendar month'],
  ['Returns', 'Worst month', 'worstM', 's', 'Calendar month'],
  ['Returns', 'Best calendar year', 'bestY', 's', 'Part years included'],
  ['Returns', 'Worst calendar year', 'worstY', 's', 'Part years included'],
  ['Returns', 'Positive days', 'posD', 'p', 'Share of days with a gain'],
  ['Returns', 'Positive months', 'posM', 'p', 'Share of months with a gain'],
  ['Returns', 'Average up month', 'avgUpM', 's', ''],
  ['Returns', 'Average down month', 'avgDnM', 's', ''],
  ['Returns', 'Win/loss ratio (days)', 'winLoss', 'x', 'Average gain day / average loss day'],
  ['Returns', 'Rolling 1-year return, lowest', 'roll1yMin', 's', 'Every 1-year window, stepped by a week'],
  ['Returns', 'Rolling 1-year return, median', 'roll1yMed', 's', ''],
  ['Returns', 'Rolling 1-year return, highest', 'roll1yMax', 's', ''],
  ['Returns', 'Rolling 1-year windows with a loss', 'roll1yNeg', 'p', ''],
  ['Risk', 'Volatility (annualised standard deviation)', 'vol', 'p', 'Daily standard deviation x sqrt(252)'],
  ['Risk', 'Downside deviation (below risk-free)', 'down', 'p', 'Only returns below the risk-free rate count'],
  ['Risk', 'Downside deviation (below zero)', 'down0', 'p', 'Only losses count'],
  ['Risk', 'Upside deviation', 'up0', 'p', 'Only gains count'],
  ['Risk', 'Maximum drawdown', 'mdd', 's', 'Largest fall from a peak'],
  ['Risk', 'Longest drawdown, peak to recovery', 'mddDays', 'd', 'Trading days, for the deepest fall'],
  ['Risk', 'Current drawdown', 'cur', 's', 'Distance from the last peak today'],
  ['Risk', 'Ulcer index', 'ulcer', 'p', 'Root mean square of drawdowns: depth and length'],
  ['Risk', 'Pain index', 'pain', 'p', 'Average drawdown'],
  ['Risk', 'VaR 95%, 1 day (historical)', 'v95', 'p', 'Loss exceeded on 1 day in 20'],
  ['Risk', 'VaR 99%, 1 day (historical)', 'v99', 'p', 'Loss exceeded on 1 day in 100'],
  ['Risk', 'Expected shortfall 95%, 1 day', 'es95', 'p', 'Average loss on the worst 5% of days'],
  ['Risk', 'Expected shortfall 99%, 1 day', 'es99', 'p', 'Average loss on the worst 1% of days'],
  ['Risk', 'Cornish-Fisher VaR 99%, 1 day', 'cfVar', 'p', 'Normal VaR corrected for skew and fat tails'],
  ['Risk', 'Skewness (daily)', 'skew', 'x', 'Below 0: big falls more common than big rises'],
  ['Risk', 'Excess kurtosis (daily)', 'kurt', 'x', 'Above 0: fatter tails than the normal curve'],
  ['Risk', 'Tail ratio', 'tailRatio', 'x', '95th percentile day / size of the 5th percentile day'],
  ['Risk-adjusted', 'Sharpe ratio', 'sharpe', 'x', `(mean return - ${(RF * 100).toFixed(1)}%) / volatility`],
  ['Risk-adjusted', 'Sortino ratio', 'sortino', 'x', '(mean return - risk-free) / downside deviation'],
  ['Risk-adjusted', 'Calmar ratio', 'calmar', 'x', 'CAGR / maximum drawdown'],
  ['Risk-adjusted', 'Martin ratio (Ulcer performance index)', 'martin', 'x', '(CAGR - risk-free) / Ulcer index'],
  ['Risk-adjusted', 'Pain ratio', 'painR', 'x', '(CAGR - risk-free) / Pain index'],
  ['Risk-adjusted', 'Omega ratio (threshold risk-free)', 'omega', 'x', 'Gains above the threshold / shortfalls below it'],
  ['Risk-adjusted', 'Gain-to-pain ratio', 'gainPain', 'x', 'Sum of daily returns / sum of daily losses'],
  ['Risk-adjusted', 'Probabilistic Sharpe ratio', 'psr', 'p', 'Chance that the true Sharpe ratio is above 0'],
  ['Risk-adjusted', 'Treynor ratio', 'treynor', 's', '(mean return - risk-free) / beta'],
  ['Risk-adjusted', 'M-squared (Modigliani)', 'm2', 's', 'Return at NIFTY 50\'s volatility'],
  ['Risk-adjusted', 'M-squared minus NIFTY 50 return', 'm2x', 's', 'Above 0: better risk-adjusted than NIFTY 50'],
  ['Against NIFTY 50', 'NIFTY 50 CAGR', 'bcagr', 's', 'Same days'],
  ['Against NIFTY 50', 'Active return (CAGR difference)', 'active', 's', 'Portfolio CAGR - NIFTY 50 CAGR'],
  ['Against NIFTY 50', 'Beta', 'beta', 'x', 'Move for a 1% NIFTY move'],
  ['Against NIFTY 50', 'Correlation', 'corr', 'x', ''],
  ['Against NIFTY 50', 'R-squared', 'r2', 'p', 'Share of daily moves explained by NIFTY 50'],
  ['Against NIFTY 50', 'Alpha, a year (regression)', 'alpha', 's', 'Return not explained by beta x NIFTY'],
  ['Against NIFTY 50', 'Alpha t-statistic', 'alphaT', 'x', 'Below 2 in size: could be luck'],
  ['Against NIFTY 50', 'Jensen\'s alpha, a year', 'jensen', 's', 'CAPM alpha on returns above the risk-free rate'],
  ['Against NIFTY 50', 'Tracking error', 'te', 'p', 'Volatility of the daily difference from NIFTY 50'],
  ['Against NIFTY 50', 'Information ratio', 'ir', 'x', 'Average active return / tracking error'],
  ['Against NIFTY 50', 'Up-market capture', 'upCap', 'p', 'Share of NIFTY\'s gain in its up months'],
  ['Against NIFTY 50', 'Down-market capture', 'dnCap', 'p', 'Share of NIFTY\'s loss in its down months (lower is better)'],
  ['Against NIFTY 50', 'Batting average (months)', 'batting', 'p', 'Months the portfolio beat NIFTY 50'],
  ['Against NIFTY 50', 'Rolling 1-year windows beating NIFTY 50', 'roll1yBeat', 'p', ''],
];

export function fmtMetric(v, f) {
  if (v == null || !Number.isFinite(v)) return '–';
  if (f === 'p') return (v * 100).toFixed(2) + '%';
  if (f === 's') return (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(2) + '%';
  if (f === 'd') return Math.round(v).toLocaleString('en-IN') + ' days';
  return (v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
}
