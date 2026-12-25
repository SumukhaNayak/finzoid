// FinZoid portfolio score out of 10, long term and short term.
// Each part turns one measure into points on a straight line between a "poor" and a "strong" level (clipped at both
// ends), times the part's weight. The weights of each score add to 10. When a part cannot be measured (for example no
// model rank for any holding) its weight is shared out over the other parts, and the table says so.
// The levels are fixed yardsticks chosen for Indian equity portfolios (NIFTY 50 price index, Jan 2015 to Dec 2026:
// 9.9% a year, volatility 16.1%, Sharpe 0.26 at a 6.5% risk-free rate, worst fall -38.4%; dividends not included). They are judgement, stated openly, not fitted.

const lin = (x, poor, strong) => (x == null || !Number.isFinite(x) ? null : Math.max(0, Math.min(1, (x - poor) / (strong - poor))));
const pc = (x, d = 1) => (x == null ? '–' : `${(x * 100).toFixed(d)}%`);
const sp = (x, d = 1) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)}%`);
const f2 = (x) => (x == null ? '–' : x.toFixed(2));

function total(parts) {
  const have = parts.filter((p) => p.f != null), wHave = have.reduce((a, p) => a + p.wt, 0), wAll = parts.reduce((a, p) => a + p.wt, 0);
  const k = wHave ? wAll / wHave : 0;
  for (const p of parts) { p.max = p.f == null ? 0 : p.wt * k; p.pts = p.f == null ? null : p.f * p.max; }
  const score = have.reduce((a, p) => a + p.pts, 0);
  return { score: Math.round(score * 10) / 10, parts, missing: parts.filter((p) => p.f == null).map((p) => p.name) };
}

export function band(s) {
  return s >= 8 ? 'Excellent' : s >= 6.5 ? 'Good' : s >= 5 ? 'Fair' : s >= 3.5 ? 'Weak' : 'Poor';
}

/** R: output of collect() in preport.js (needs R.down from downside.js) */
export function scorePortfolio(R) {
  const M = R.M, MB = R.MB, Dn = R.down;
  const maxRisk = R.rc && R.rc.share ? Math.max(...R.rc.share) : null;
  // an index, a fund or a share ETF already holds many stocks: count each as 20 equal holdings (gold and silver ETFs as one)
  const spread = (id) => { const a = R.P.M.byId.get(id) || {}; return a.kind === 'fund' || (a.kind === 'index' && id !== 'INDIAVIX') || (a.sector === 'ETF' && !/gold|silver/i.test(a.name || '')) ? 20 : 1; };
  const effX = 1 / R.P.ids.reduce((a, id, i) => a + (R.P.w[i] ** 2) / spread(id), 0);
  const pooled = R.P.ids.some((id) => spread(id) > 1);
  const L = [
    { area: 'Return', name: 'Growth against the NIFTY 50', wt: 1.5, val: `${sp(M.cagr)} a year vs ${sp(M.bcagr)}`, f: lin(M.active, -0.05, 0.05), rule: 'CAGR gap: −5 points = 0, +5 points = full' },
    { area: 'Risk-adjusted', name: 'Sharpe ratio', wt: 1.5, val: `${f2(M.sharpe)} (NIFTY 50 ${f2(MB.sharpe)})`, f: lin(M.sharpe, 0, 1), rule: '0 = 0, 1.0 or more = full' },
    { area: 'Risk-adjusted', name: 'Sortino ratio', wt: 1, val: `${f2(M.sortino)} (NIFTY 50 ${f2(MB.sortino)})`, f: lin(M.sortino, 0, 1.5), rule: '0 = 0, 1.5 or more = full' },
    { area: 'Downside', name: 'Worst fall from a high', wt: 1, val: `${sp(M.mdd)} (NIFTY 50 ${sp(MB.mdd)})`, f: lin(M.mdd, -0.45, -0.1), rule: '−45% = 0, −10% = full' },
    { area: 'Downside', name: 'Downside beta', wt: 1, val: Dn ? `${f2(Dn.p.bD)} (upside ${f2(Dn.p.bU)})` : '–', f: Dn ? lin(Dn.p.bD, 1.3, 0.6) : null, rule: '1.3 = 0, 0.6 or less = full' },
    { area: 'Downside', name: 'Down-market capture', wt: 0.5, val: pc(M.dnCap, 0), f: lin(M.dnCap, 1.2, 0.7), rule: '120% = 0, 70% = full' },
    { area: 'Diversification', name: 'Effective number of holdings', wt: 1, val: pooled ? `${effX.toFixed(1)} (funds, indices and share ETFs count as 20)` : `${R.eff.toFixed(1)} of ${R.P.w.length}`, f: lin(effX, 2, 12), rule: '2 = 0, 12 or more = full' },
    { area: 'Diversification', name: 'Diversification ratio', wt: 0.5, val: f2(R.divRatio), f: lin(R.divRatio, 1, 1.6), rule: '1.0 = 0, 1.6 or more = full' },
    { area: 'Diversification', name: 'Largest share of the risk', wt: 0.5, val: pc(maxRisk, 0), f: lin(maxRisk, 0.5, 0.15), rule: '50% = 0, 15% or less = full' },
    { area: 'Consistency', name: '1-year windows with a loss', wt: 0.5, val: pc(M.roll1yNeg, 0), f: lin(M.roll1yNeg, 0.5, 0.05), rule: '50% = 0, 5% or less = full' },
    { area: 'Consistency', name: 'Chance the true Sharpe is above 0', wt: 0.5, val: pc(M.psr, 0), f: lin(M.psr, 0.5, 0.95), rule: '50% = 0, 95% = full' },
    { area: 'Liquidity', name: 'Liquidity score (money-weighted)', wt: 0.5, val: R.liq && R.liq.score != null ? `${Math.round(R.liq.score)} of 100` : '–', f: R.liq ? lin(R.liq.score, 20, 80) : null, rule: '20 = 0, 80 or more = full' },
  ];
  // short term: next few weeks to months
  const r = R.P.r, n = r.length;
  const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
  const volNow = n > 260 ? sd(r.slice(-21)) / sd(r.slice(-252)) : null;
  const sig = R.sig, money = (pred) => (sig ? sig.rows.filter(pred).reduce((a, x) => a + x.w, 0) : null);
  const exitW = money((x) => x.v === 'Exit'), addW = money((x) => x.v === 'Add' || x.v === 'Hold');
  const al = R.al ? R.al.list : [];
  const wOf = (id) => { const k = R.P.ids.indexOf(id); return k >= 0 ? R.P.w[k] : 0; };
  const newsW = R.al ? [...new Set(al.filter((x) => x.kind === 'news').map((x) => x.id))].reduce((a, id) => a + wOf(id), 0) : null;
  const credW = R.al ? [...new Set(al.filter((x) => x.kind === 'credit').map((x) => x.id))].reduce((a, id) => a + wOf(id), 0) : null;
  const tone = sig && sig.R ? sig.R.tone : null, reg = sig && sig.R ? sig.R.label : null;
  const model = R.model && R.model.score != null && R.model.coverage > 0.2 ? R.model : null;
  const S = [
    { area: 'Models', name: 'Stock-ranking model, money-weighted rank', wt: 2, val: model ? `${pc(model.score, 0)} on ${pc(model.coverage, 0)} of the money` : '–', f: model ? lin(model.score, 0.3, 0.7) : null, rule: '30% = 0, 70% = full' },
    { area: 'Signals', name: 'Money with no sell signal', wt: 1.5, val: exitW == null ? '–' : `${pc(1 - exitW, 0)} (sell signal on ${pc(exitW, 0)})`, f: exitW == null ? null : lin(exitW, 0.5, 0), rule: '50% with a sell signal = 0, none = full' },
    { area: 'Momentum', name: 'Last 3 months against the NIFTY 50', wt: 1, val: `${sp(M.t3m)} vs ${sp(MB.t3m)}`, f: M.t3m == null ? null : lin(M.t3m - MB.t3m, -0.08, 0.08), rule: '−8 points = 0, +8 points = full' },
    { area: 'Outlook', name: 'Chance of a loss over the next year', wt: 1, val: R.cone ? pc(R.cone.pLoss, 0) : '–', f: R.cone ? lin(R.cone.pLoss, 0.45, 0.15) : null, rule: '45% = 0, 15% = full' },
    { area: 'Volatility', name: 'Volatility now against its 1-year level', wt: 1, val: volNow == null ? '–' : `${volNow.toFixed(2)} times`, f: lin(volNow, 1.6, 0.8), rule: '1.6 times = 0, 0.8 times = full' },
    { area: 'Risk model', name: 'Large losses against the risk model', wt: 0.5, val: R.kp ? `${R.kp.x} vs ${R.kp.expected.toFixed(1)} expected` : '–', f: R.kp && R.kp.expected ? lin(R.kp.x / R.kp.expected, 2.5, 1) : null, rule: '2.5 times expected = 0, as expected = full' },
    { area: 'Drawdown', name: 'Distance below the last high', wt: 0.5, val: sp(M.cur), f: lin(M.cur, -0.2, 0), rule: '−20% = 0, at a high = full' },
    { area: 'Sentiment', name: 'Money without negative news', wt: 0.5, val: newsW == null ? '–' : `negative news on ${pc(newsW, 0)}`, f: newsW == null ? null : lin(newsW, 0.3, 0), rule: '30% = 0, none = full' },
    { area: 'Sentiment', name: 'Market news tone (5 days)', wt: 0.5, val: tone == null ? '–' : f2(tone), f: lin(tone, -0.3, 0.3), rule: '−0.3 = 0, +0.3 = full' },
    { area: 'Market', name: 'Market conditions', wt: 0.5, val: reg || '–', f: reg == null ? null : reg === 'Risk-on' ? 1 : reg === 'Mixed' ? 0.5 : 0, rule: 'risk-off = 0, mixed = half, risk-on = full' },
    { area: 'Credit', name: 'Money without a credit warning', wt: 0.5, val: credW == null ? '–' : `credit warning on ${pc(credW, 0)}`, f: credW == null ? null : lin(credW, 0.2, 0), rule: '20% = 0, none = full' },
    { area: 'Liquidity', name: 'Days to sell the largest holding', wt: 0.5, val: R.liq ? (R.liq.maxDays < 0.1 ? 'under 0.1 days' : `${R.liq.maxDays.toFixed(1)} days`) : '–', f: R.liq ? lin(R.liq.maxDays, 5, 1) : null, rule: '5 days = 0, 1 day or less = full' },
  ];
  const long = total(L), short = total(S);
  const overall = Math.round((0.6 * long.score + 0.4 * short.score) * 10) / 10;
  const best = (s) => s.parts.filter((p) => p.pts != null).sort((a, b) => b.pts / b.max - a.pts / a.max);
  return { long, short, overall, bands: { long: band(long.score), short: band(short.score), overall: band(overall) },
    strong: { long: best(long).slice(0, 3), short: best(short).slice(0, 3) }, weak: { long: best(long).slice(-3).reverse(), short: best(short).slice(-3).reverse() } };
}
