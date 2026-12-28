// The portfolio report as a list of blocks (title, sections, paragraphs, tables, figures, lists).
// report_pdf.js typesets the blocks as a PDF; report_tex.js writes the same blocks as LaTeX source.
// Inline markup in text: **bold**. Minus signs use U+2212.
import { ROWS, fmtMetric } from './metrics.js';
import { RF } from './pengine.js';

const M_ = '\u2212';
const pc = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + Math.abs(v * 100).toFixed(d) + '%');
const sp = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : (v >= 0 ? '+' : M_) + Math.abs(v * 100).toFixed(d) + '%');
const nm = (v, d = 2) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + Math.abs(v).toFixed(d));
const rs = (v) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? M_ : '') + 'Rs ' + Math.round(Math.abs(v)).toLocaleString('en-IN'));
const mn = (t) => String(t).replace(/(^|[\s(])-(?=\d)/g, `$1${M_}`);
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const longDate = (d) => { const [y, m, dd] = d.split('-'); return `${+dd} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+m - 1]} ${y}`; };

function short(R, i) {
  const id = R.P.ids[i], n = R.P.names[i];
  if (id.startsWith('MF:')) return cut(n.replace(/ Fund.*$/i, '').replace(/ - .*$/, ''), 22);
  if (id.startsWith('US:')) return id.slice(3) + ' (US)';
  return id;
}

export function reportDoc(R) {
  const B = [];
  const P = R.P, M = R.M, MB = R.MB, V = R.value;
  const n = P.ids.length;
  const add = (b) => B.push(b);
  const para = (text, o = {}) => add({ t: 'p', text, ...o });
  const winName = { '1y': 'one year', '3y': 'three years', '5y': 'five years', max: 'since 2015' }[R.window] || R.window;
  const top = R.per.slice().sort((a, b) => b.risk - a.risk)[0];
  const best = R.per.slice().sort((a, b) => b.contrib - a.contrib)[0];
  const n1 = R.dec.filter((d) => d.pri === 1).length, n2 = R.dec.filter((d) => d.pri === 2).length;

  add({ t: 'title', brand: 'FinZoid by Sumukha', title: 'Portfolio Report', author: 'FinZoid · Made by Sumukha K Nayak', date: `Data to ${longDate(R.date)}${R.liveAt ? `, delayed prices at ${R.liveAt} (before the close)` : ''}` });
  add({ t: 'abstract', text: `This report analyses a portfolio of ${n} holding${n > 1 ? 's' : ''} over ${R.days.toLocaleString('en-IN')} trading days, from ${longDate(R.start)} to ${longDate(R.date)} (history window: ${winName}${R.days < { '1y': 240, '3y': 740, '5y': 1240 }[R.window] ? '; it starts later because one holding has a shorter price history, and only days on which every holding has a price are used' : ''}). The portfolio grew at ${pc(M.cagr)} a year against ${pc(M.bcagr)} for the NIFTY 50, with volatility of ${pc(M.vol)} (NIFTY 50: ${pc(M.bvol)}), a Sharpe ratio of ${nm(M.sharpe)} (NIFTY 50: ${nm(M.bsharpe)}) and a worst fall of ${pc(M.mdd)}. ${top.name} carries the largest share of risk (${pc(top.risk, 0)} on ${pc(top.w, 0)} of the money). The rule checks in Section {{sec:dec}} raise ${n1} item${n1 === 1 ? '' : 's'} to act on and ${n2} to review.${R.score ? ` Combining all the models, the portfolio scores ${R.score.long.score.toFixed(1)} out of 10 for the long term and ${R.score.short.score.toFixed(1)} for the short term (Section {{sec:score}}).` : ''} All results come from past prices and stated rules; they are not investment advice.` });

  // 1 Summary
  add({ t: 'sec', title: 'Summary' });
  para(`Table {{tab:key}} sets the main figures of the portfolio beside those of the NIFTY 50 over the same days. Table {{tab:card}} grades the portfolio against simple yardsticks, which are stated in Section {{sec:dec}}. On a value of ${rs(V)}, a one-day loss larger than ${rs(R.v99[2].v * V)} should happen on about one trading day in a hundred (filtered historical VaR at 99%).`, { noindent: true });
  add({ t: 'table', caption: 'Key figures', label: 'key', cols: [{ h: '' }, { h: 'Portfolio', a: 'r' }, { h: 'NIFTY 50', a: 'r' }], rows: [
    ['Total return', sp(M.tot), sp(MB.tot)], ['CAGR', sp(M.cagr), sp(MB.cagr)], ['Volatility, a year', pc(M.vol), pc(MB.vol)],
    ['Sharpe ratio', nm(M.sharpe), nm(MB.sharpe)], ['Sortino ratio', nm(M.sortino), nm(MB.sortino)], ['Calmar ratio', nm(M.calmar), nm(MB.calmar)],
    ['Maximum drawdown', sp(M.mdd), sp(MB.mdd)], ['Beta to NIFTY 50', nm(M.beta), '1.00'], ['Alpha, a year (t-statistic)', `${sp(M.alpha)} (${nm(M.alphaT, 1)})`, '–'],
    ['VaR 99%, 1 day, historical', pc(M.v99, 2), pc(MB.v99, 2)], ['Expected shortfall 99%, 1 day', pc(M.es99, 2), pc(MB.es99, 2)]] });
  add({ t: 'table', caption: 'Scorecard', label: 'card', cols: [{ h: 'Area' }, { h: 'Grade' }, { h: 'Based on', w: 0.55 }], rows: R.card.map((c) => [c[0], `**${c[1]}**`, mn(c[2])]) });

  // 2 Holdings
  add({ t: 'sec', title: 'Holdings' });
  para(`Table {{tab:hold}} lists each holding with its own figures over the same days. The return contribution is the weight times the holding's average daily return, annualised, so the contributions add up to the portfolio's arithmetic mean return of ${pc(M.am)}. The risk share is each holding's part of the portfolio variance, from the covariance of daily returns; the shares add up to 100%. ${best.name} added the most return (${sp(best.contrib)} a year).`, { noindent: true });
  add({ t: 'table', caption: 'Holdings over the history window', label: 'hold', small: true, cols: [{ h: 'Holding', w: 0.24 }, { h: 'Weight', a: 'r' }, { h: 'CAGR', a: 'r' }, { h: 'Volatility', a: 'r' }, { h: 'Sharpe', a: 'r' }, { h: 'Sortino', a: 'r' }, { h: 'Max fall', a: 'r' }, { h: 'Beta', a: 'r' }, { h: 'Return contrib.', a: 'r' }, { h: 'Risk share', a: 'r' }],
    rows: R.per.map((x) => [cut(x.name, 40), pc(x.w), sp(x.m.cagr), pc(x.m.vol), nm(x.m.sharpe), nm(x.m.sortino), sp(x.m.mdd, 0), nm(x.m.beta), sp(x.contrib), pc(x.risk)]), total: ['Portfolio', '100.0%', sp(M.cagr), pc(M.vol), nm(M.sharpe), nm(M.sortino), sp(M.mdd, 0), nm(M.beta), sp(M.am), '100.0%'] });
  add({ t: 'table', caption: 'Mix by sector and asset type', cols: [{ h: 'Group' }, { h: 'Weight', a: 'r' }], rows: R.sec.map((s) => [s.k, pc(s.w)]) });

  // 3 Performance
  add({ t: 'sec', title: 'Performance' });
  para(`Figure {{fig:growth}} shows the growth of Rs 100 in the portfolio and in the NIFTY 50. The mix is held at constant weights (rebalanced daily), stocks use prices adjusted for splits and dividends, and mutual funds use their net asset value after fund expenses. Figure {{fig:dd}} shows the fall from the last peak on each day.`, { noindent: true });
  add({ t: 'fig', caption: 'Growth of Rs 100', label: 'growth', chart: { kind: 'line', x: P.A.dates, dates: true, ylabel: 'Rs', series: [{ name: 'Portfolio', y: R.growth, color: 'blue', width: 1.1 }, { name: 'NIFTY 50', y: R.growthB, color: 'gray', width: 0.8 }] } });
  add({ t: 'fig', caption: 'Drawdown: fall from the last peak', label: 'dd', chart: { kind: 'line', x: P.A.dates, dates: true, ylabel: '%', h: 0.3, series: [{ name: 'Portfolio', y: drawdown(R.growth).map((v) => v * 100), color: 'red', width: 0.9, fill: true }, { name: 'NIFTY 50', y: drawdown(R.growthB).map((v) => v * 100), color: 'gray', width: 0.6 }] } });
  add({ t: 'sub', title: 'Returns over different periods' });
  const tr = [['Last 1 month', 't1m'], ['Last 3 months', 't3m'], ['Last 6 months', 't6m'], ['Year to date', 'ytd'], ['Last 1 year', 't1y'], ['Last 3 years, a year', 't3y'], ['Last 5 years, a year', 't5y'], ['Whole window, a year (CAGR)', 'cagr'], ['Whole window, total', 'tot']];
  add({ t: 'table', caption: 'Trailing returns', cols: [{ h: 'Period' }, { h: 'Portfolio', a: 'r' }, { h: 'NIFTY 50', a: 'r' }, { h: 'Difference', a: 'r' }], rows: tr.filter(([, k]) => M[k] != null).map(([l, k]) => [l, sp(M[k]), sp(MB[k]), sp(M[k] - MB[k])]) });
  add({ t: 'table', caption: 'Calendar-year returns (first and last years may be part years)', cols: [{ h: 'Year' }, { h: 'Portfolio', a: 'r' }, { h: 'NIFTY 50', a: 'r' }, { h: 'Difference', a: 'r' }], rows: R.yr.map(([y, v]) => [y, sp(v), sp(R.yrB.get(y)), sp(v - (R.yrB.get(y) ?? 0))]) });
  const yrs = [...new Set(R.mon.map((x) => x[0].slice(0, 4)))];
  const ym = new Map(R.yr);
  add({ t: 'table', caption: 'Monthly returns of the portfolio, %', small: true, cols: [{ h: 'Year' }, ...MON.map((m) => ({ h: m, a: 'r' })), { h: 'Year', a: 'r' }],
    rows: yrs.map((y) => [y, ...MON.map((_, i) => { const k = `${y}-${String(i + 1).padStart(2, '0')}`; const f = R.mon.find((x) => x[0] === k); return f ? nm(f[1] * 100, 1) : ''; }), `**${nm(ym.get(y) * 100, 1)}**`]) });
  add({ t: 'table', caption: 'The five worst drawdowns', cols: [{ h: 'Fall', a: 'r' }, { h: 'Peak' }, { h: 'Lowest' }, { h: 'Recovered' }, { h: 'Days falling', a: 'r' }, { h: 'Days to recover', a: 'r' }],
    rows: M.ddList.map((e) => [sp(e.depth), e.peak, e.trough, e.rec || 'not yet', String(e.fall), e.back == null ? '–' : String(e.back)]) });
  if (R.roll) {
    para(`Figure {{fig:roll}} shows the return, volatility and beta over each one-year window, stepped by a week. Over all such windows the one-year return ranged from ${sp(M.roll1yMin, 0)} to ${sp(M.roll1yMax, 0)} (median ${sp(M.roll1yMed, 0)}); ${pc(M.roll1yNeg, 0)} of them lost money and ${pc(M.roll1yBeat, 0)} beat the NIFTY 50.`);
    const xr = R.roll.idx.map((i) => P.A.dates[i]);
    add({ t: 'fig', caption: 'Rolling one-year figures', label: 'roll', chart: { kind: 'line', x: xr, dates: true, ylabel: '%', series: [{ name: '1-year return', y: R.roll.ret.map((v) => v * 100), color: 'blue', width: 1 }, { name: 'Volatility', y: R.roll.vol.map((v) => v * 100), color: 'orange', width: 0.9 }, { name: 'Beta x 100', y: R.roll.beta.map((v) => v * 100), color: 'green', width: 0.9, dash: true }] } });
  }

  // 4 All metrics
  add({ t: 'sec', title: 'All metrics' });
  para(`Table {{tab:all}} gives ${ROWS.length} measures of return, risk and risk-adjusted return, and the portfolio's figures against the NIFTY 50. Annual figures use 252 trading days. The risk-free rate is ${pc(RF)} a year, close to the one-year Treasury bill yield. Definitions are in Appendix A.`, { noindent: true });
  const BK = new Set(['bcagr', 'active', 'beta', 'corr', 'r2', 'alpha', 'alphaT', 'jensen', 'te', 'ir', 'upCap', 'dnCap', 'batting', 'roll1yBeat', 'treynor', 'm2', 'm2x']);
  const groups = [], mrows = [];
  let lastG = null;
  ROWS.forEach(([g, l, k, f]) => {
    if (g !== lastG) { groups.push(mrows.length); mrows.push([`**${g}**`, '', '']); lastG = g; }
    const b = BK.has(k) ? (k === 'bcagr' ? fmtMetric(M.bcagr, f) : '') : fmtMetric(MB[k], f);
    mrows.push([l, fmtMetric(M[k], f).replace('−', M_), b.replace('−', M_)]);
  });
  add({ t: 'table', caption: 'Every metric, portfolio and NIFTY 50', label: 'all', small: true, long: true, cols: [{ h: 'Metric' }, { h: 'Portfolio', a: 'r' }, { h: 'NIFTY 50', a: 'r' }], rows: mrows, groups: groups.slice(1) });

  // 5 Risk
  add({ t: 'sec', title: 'Risk' });
  para(`Value at risk (VaR) is the loss that should be exceeded on only a small share of days; expected shortfall (ES) is the average loss on those days. Table {{tab:var}} estimates both one day ahead in four ways on ${rs(V)}.`, { noindent: true });
  add({ t: 'table', caption: 'One-day VaR and expected shortfall', label: 'var', small: true, cols: [{ h: 'Method' }, { h: 'VaR 95%', a: 'r' }, { h: 'VaR 99%', a: 'r' }, { h: 'ES 99%', a: 'r' }, { h: 'VaR 99%, Rs', a: 'r' }, { h: 'How it works', w: 0.34 }],
    rows: R.v99.map((x, i) => [x.m, pc(R.v95[i].v, 2), pc(x.v, 2), pc(x.es, 2), rs(x.v * V), x.note]) });
  para(`**Backtest.** A rolling historical 99% VaR was compared with the next day's return over the last ${R.kp.n} days. Losses beyond the VaR happened ${R.kp.x} times against ${nm(R.kp.expected, 1)} expected. The Kupiec test gives p = ${nm(R.kp.p, 3)}: ${R.kp.p < 0.05 ? 'the model is rejected at the 5% level, so plain historical VaR understates the risk of this mix.' : 'the model is not rejected at the 5% level.'}`);
  para(`**Diversification.** The portfolio has ${nm(R.eff, 1)} effective holdings (one divided by the sum of squared weights) and a diversification ratio of ${nm(R.divRatio)}: the weighted average volatility of the holdings divided by the portfolio's volatility. A ratio of 1 means mixing them removes no risk.`);
  add({ t: 'fig', caption: 'Share of the money and share of the risk', chart: { kind: 'bars', cats: R.per.map((_, i) => short(R, i)), ylabel: '%', series: [{ name: 'Weight', y: R.per.map((x) => x.w * 100), color: 'gray' }, { name: 'Risk share', y: R.per.map((x) => x.risk * 100), color: 'red' }] } });
  if (n >= 2 && n <= 10) add({ t: 'table', caption: 'Correlation of daily returns', small: true, cols: [{ h: '' }, ...R.per.map((_, i) => ({ h: short(R, i), a: 'r' }))], rows: R.corr.map((row, i) => [short(R, i), ...row.map((v, j) => (j < i ? nm(v) : j === i ? '1' : ''))]) });

  // Downside analysis
  if (R.down) {
    const Dn = R.down, p = Dn.p, b = Dn.b;
    add({ t: 'sec', title: 'Downside analysis', label: 'down' });
    para(`Ordinary beta and volatility treat gains and losses alike. The measures in Table {{tab:down}} look only at bad days. Downside beta is the beta measured on days the NIFTY 50 is below its average day, upside beta on the other days (Bawa and Lindenberg 1977; Ang, Chen and Xing 2006); the semi-variance beta of Estrada (2002) uses only the below-average parts of both series. Tail beta is the portfolio's average return on the NIFTY 50's worst 5% of days divided by the NIFTY 50's average on those days, and tail dependence is how often the portfolio has one of its own worst 5% of days on those days (5% would mean no link, 100% a perfect link).`, { noindent: true });
    add({ t: 'table', caption: 'Downside measures, portfolio and NIFTY 50', label: 'down', small: true, cols: [{ h: 'Measure' }, { h: 'Portfolio', a: 'r' }, { h: 'NIFTY 50', a: 'r' }, { h: 'What it shows', w: 0.42 }], rows: [
      ['Beta (all days)', nm(p.beta), '1.00', 'move for a 1% NIFTY 50 move'],
      ['Downside beta', nm(p.bD), '1.00', 'the same, on below-average NIFTY 50 days'],
      ['Upside beta', nm(p.bU), '1.00', 'the same, on above-average days'],
      ['Beta asymmetry (down minus up)', nm(p.asym), '0.00', 'above 0: falls harder than it rises'],
      ['Semi-variance beta (Estrada)', nm(p.bEst), '1.00', 'below-average parts of both series only'],
      ['Downside correlation', nm(p.cD), '1.00', 'correlation on below-average days'],
      ['Upside correlation', nm(p.cU), '1.00', 'correlation on above-average days'],
      ['Daily down capture', pc(p.capD, 0), '100%', 'average move on NIFTY 50 down days, as a share of its fall'],
      ['Daily up capture', pc(p.capU, 0), '100%', 'the same on up days'],
      ['Tail beta (worst 5% of days)', nm(p.tailBeta), '1.00', 'how much of a sharp market fall is shared'],
      ['Lower tail dependence', pc(p.tailDep, 0), '100%', 'own worst days on the market\u2019s worst days'],
      ['Semi-deviation, a year', pc(Dn.semi), pc(Dn.semiB), 'volatility of below-average days only'],
      ['Expected shortfall 95%, 1 day', pc(Dn.es95, 2), pc(Dn.es95B, 2), 'average loss on the worst 5% of days'],
      ['Expected shortfall 99%, 1 day', pc(Dn.es99, 2), pc(Dn.es99B, 2), 'average loss on the worst 1% of days'],
      ['Worst 21 trading days', pc(Dn.w21), pc(Dn.w21B), 'worst one-month stretch'],
      ['Worst 63 trading days', pc(Dn.w63), pc(Dn.w63B), 'worst three-month stretch'],
      ['Time below a previous high', pc(Dn.under, 0), pc(Dn.underB, 0), 'share of days under water'],
      ['Longest spell below a high', `${Dn.longest} days`, `${Dn.longestB} days`, 'counted in trading days'],
      ['Average losing day', pc(Dn.avgLoss, 2), pc(Dn.avgLossB, 2), `losses on ${pc(Dn.lossDays, 0)} of days`],
    ] });
    if (Dn.crashN) para(`**Sharp market falls.** On the ${Dn.crashN} day${Dn.crashN > 1 ? 's' : ''} the NIFTY 50 fell 2% or more, it fell ${pc(-Dn.crashB, 2)} on average and the portfolio ${pc(-Dn.crashP, 2)}; the portfolio did worse than the index on ${pc(Dn.crashWorse, 0)} of them.`);
    para(`**By holding.** Table {{tab:downh}} gives each holding's betas against the NIFTY 50 and its share of the portfolio's downside beta (weight times downside beta, as a share of the total). A holding whose share of the downside is much larger than its weight is where the falls come from.`);
    add({ t: 'table', caption: 'Downside by holding', label: 'downh', small: true, cols: [{ h: 'Holding' }, { h: 'Weight', a: 'r' }, { h: 'Beta', a: 'r' }, { h: 'Down beta', a: 'r' }, { h: 'Up beta', a: 'r' }, { h: 'Down capture', a: 'r' }, { h: 'Tail beta', a: 'r' }, { h: 'ES 95%', a: 'r' }, { h: 'Share of downside', a: 'r' }],
      rows: Dn.per.map((x, i) => [short(R, i), pc(x.w, 1), nm(x.beta), nm(x.bD), nm(x.bU), pc(x.capD, 0), nm(x.tailBeta), pc(x.es95, 2), pc(x.shareD, 1)]) });
    add({ t: 'fig', caption: 'Downside and upside beta of each holding', label: 'betas', chart: { kind: 'bars', cats: Dn.per.map((_, i) => short(R, i)), ylabel: 'beta', series: [{ name: 'Downside beta', y: Dn.per.map((x) => x.bD ?? 0), color: 'red' }, { name: 'Upside beta', y: Dn.per.map((x) => x.bU ?? 0), color: 'gray' }] } });
    if (Dn.roll.length > 20) {
      let lastD = 1, lastU = 1;
      add({ t: 'fig', caption: 'Rolling one-year downside and upside beta', label: 'rollbeta', chart: { kind: 'line', x: Dn.roll.map((x) => x[0]), dates: true, ylabel: 'beta', h: 0.3, series: [{ name: 'Downside beta', y: Dn.roll.map((x) => (lastD = x[1] ?? lastD)), color: 'red', width: 1 }, { name: 'Upside beta', y: Dn.roll.map((x) => (lastU = x[2] ?? lastU)), color: 'gray', width: 0.8 }] } });
    }
  }

  // Liquidity
  if (R.liq) {
    const Q = R.liq, s1 = Q.sched.find((x) => x.d === 1);
    const bp = (v) => (v == null ? '–' : Math.round(v * 1e4).toString());
    add({ t: 'sec', title: 'Liquidity', label: 'liq' });
    para(`Liquidity is how quickly and cheaply a holding can be sold. In Table {{tab:liq}}, 'Rs cr a day' is the average daily traded value over the last 60 trading days; all measures use the last ${Q.window} trading days of NSE prices and volumes to ${longDate(Q.date)}. A position is assumed to be sold at no more than ${pc(Q.part, 0)} of each day's traded value, a common desk rule. At that pace ${pc(s1.sold, 0)} of the portfolio can be sold in one day${Q.maxDays != null ? ` and all of it in ${Q.maxDays < 0.01 ? 'under 0.01' : nm(Q.maxDays, 2)} days` : ''}${Q.worst && Q.worst.days > 0.5 ? `; ${Q.worst.name} is the slowest` : ''}.`, { noindent: true });
    add({ t: 'table', caption: 'Liquidity of each holding', label: 'liq', small: true, cols: [{ h: 'Holding' }, { h: 'Value', a: 'r' }, { h: 'Rs cr a day', a: 'r' }, { h: 'Days to sell', a: 'r' }, { h: 'Amihud', a: 'r' }, { h: 'Spread, bp', a: 'r' }, { h: 'Exit cost', a: 'r' }, { h: 'Grade', a: 'r' }],
      rows: Q.rows.map((r, i) => [short(R, i), rs(r.value), r.adv == null ? '–' : nm(r.adv, r.adv < 10 ? 1 : 0), r.days == null ? '–' : r.kind === 'fund' ? '1–3' : r.days < 0.01 ? '<0.01' : nm(r.days, 2), r.amihud == null ? '–' : nm(r.amihud, 3), bp(r.cs), r.cost == null ? '–' : pc(r.cost, 2), r.kind === 'stock' ? `${r.grade} (${Math.round(r.score)})` : '–']) });
    para(`**Measures.** Amihud illiquidity (Amihud 2002) is the average absolute daily return per Rs 100 crore traded: the price move that each rupee of trading causes. The spread estimate is the Corwin and Schultz (2012) high-low estimator. The grade ranks each stock among ${Q.n} NIFTY 500 stocks and ETFs on traded value, Amihud and two spread estimators (Corwin-Schultz; Abdi and Ranaldo 2017), averaged as percentiles into a score out of 100: A is 80 or more, B 60 to 80, C 40 to 60, D 20 to 40 and E below 20. The median NIFTY 100 stock trades Rs ${Math.round(Q.med['NIFTY 100'].adv).toLocaleString('en-IN')} crore a day, the median of the rest of the NIFTY 500 Rs ${Math.round(Q.med['NIFTY 500'].adv).toLocaleString('en-IN')} crore.`);
    para(`**Cost of selling and liquidity-adjusted VaR.** Selling everything today would cost about ${rs(Q.costRs)} (${pc(Q.cost, 2)}): market impact from the square-root law (daily volatility times the square root of the position over daily traded value; Almgren et al. 2005) plus half the estimated spread. Adding half of (average spread + 3 standard deviations of the spread) to the historical one-day 99% VaR, as in Bangia, Diebold, Schuermann and Stroh (1999), raises it from ${rs(Q.varRs)} to ${rs(Q.lvarRs)}. Spread estimates from daily highs and lows overstate the true spread of very liquid stocks (actual NIFTY 100 spreads are a few basis points), so these costs are upper figures.`);
  }

  // 6 Stress tests and scenarios
  add({ t: 'sec', title: 'Stress tests and scenarios' });
  para('Table {{tab:crisis}} replays past Indian market shocks on today\'s weights, held without trading through each window. A holding without data at the time is estimated as its beta times the NIFTY 50 move.', { noindent: true });
  add({ t: 'table', caption: 'Past crises replayed', label: 'crisis', small: true, cols: [{ h: 'Scenario' }, { h: 'Dates' }, { h: 'Portfolio', a: 'r' }, { h: 'NIFTY 50', a: 'r' }, { h: 'Rs', a: 'r' }, { h: 'Estimated', a: 'r' }],
    rows: R.stress.map((s) => [s.n, s.a === s.b ? s.a : `${s.a} to ${s.b}`, sp(s.port), sp(s.nifty), rs(s.port * V), s.proxy ? String(s.proxy) : '–']) });
  if (R.scen.length) {
    para('Table {{tab:scen}} moves one market at a time. The sensitivity comes from a regression of weekly portfolio returns on weekly returns of that market, so it already includes what other markets usually do alongside it. A low R² means the market explains little of the portfolio\'s moves.');
    add({ t: 'table', caption: 'Market scenarios', label: 'scen', cols: [{ h: 'Scenario' }, { h: 'Sensitivity', a: 'r' }, { h: 'R²', a: 'r' }, { h: 't', a: 'r' }, { h: 'Portfolio', a: 'r' }, { h: 'Rs', a: 'r' }],
      rows: R.scen.map((x) => [`${x.name} ${sp(x.shock, 0)}`, nm(x.beta), pc(x.r2, 0), nm(x.t, 1), sp(x.port), rs(x.port * V)]) });
  }

  // 7 Volatility
  add({ t: 'sec', title: 'Volatility forecast' });
  if (R.vol) {
    const best = Object.entries(R.vol.score).sort((a, b) => a[1] - b[1])[0][0];
    const lr = R.vol.garch.a + R.vol.garch.b;
    para(`Three models forecast tomorrow's volatility. EWMA weights recent squared returns with a decay factor of 0.94; GARCH(1,1) adds a pull towards a long-run level; HAR uses averages over one day, one week and one month. Each was fitted on the days before a test window and scored on it with the QLIKE loss (lower is better). ${best} scored best. GARCH persistence is ${nm(lr, 3)}, so a shock to volatility halves in about ${Math.round(Math.log(0.5) / Math.log(lr))} trading days, and the long-run level is ${pc(Math.sqrt(R.vol.garch.om / (1 - lr) * 252))} a year.`, { noindent: true });
    add({ t: 'table', caption: 'Volatility forecasts for the next day', cols: [{ h: 'Model' }, { h: 'Volatility, a year', a: 'r' }, { h: 'Daily', a: 'r' }, { h: 'QLIKE', a: 'r' }], rows: Object.entries(R.vol.next).map(([k, v]) => [k, pc(Math.sqrt(v * 252)), pc(Math.sqrt(v), 2), nm(R.vol.score[k], 4)]) });
  } else para('The models need at least 400 days of history. Choose a longer window to include them.', { noindent: true });

  // 8 Outlook
  const O = R.cone;
  add({ t: 'sec', title: 'One-year outlook' });
  para(`Each of 5,000 simulated paths draws twelve monthly returns from the ${O.nBlocks.toLocaleString('en-IN')} real 21-day returns of this mix in the history window. Each draw is centred and rescaled to the ${O.model} variance forecast for that month, so today's volatility of ${pc(O.volNow)} fades towards the long-run ${pc(O.volLR)}. The drift is half the past average return (${pc(O.pastDrift)} a year) plus half the risk-free rate, ${pc(O.drift)} a year in total, because past averages are a noisy guide to future returns. Figure {{fig:fan}} and Table {{tab:range}} show the range; this describes what could happen under these assumptions, not a forecast of what will.`, { noindent: true });
  add({ t: 'fig', label: 'fan', caption: 'Simulated value of Rs 100: 5–95% and 25–75% ranges and the middle path', chart: { kind: 'line', x: Array.from({ length: O.months + 1 }, (_, i) => i), xlabel: 'Months ahead', ylabel: 'Rs', bands: [[O.band[0], O.band[4], 0.88], [O.band[1], O.band[3], 0.76]].map(([a, b, s]) => [a.map((v) => v * 100), b.map((v) => v * 100), s]), series: [{ name: 'Middle', y: O.band[2].map((v) => v * 100), color: 'blue', width: 1.1 }] } });
  add({ t: 'table', label: 'range', caption: `Range of outcomes on ${rs(V)}`, cols: [{ h: 'After' }, { h: '5%', a: 'r' }, { h: '25%', a: 'r' }, { h: 'Middle', a: 'r' }, { h: '75%', a: 'r' }, { h: '95%', a: 'r' }, { h: 'Chance of loss', a: 'r' }, { h: '5% case, Rs', a: 'r' }],
    rows: O.at.map((x) => [`${x.m} month${x.m > 1 ? 's' : ''}`, sp(x.p5), sp(x.p25), sp(x.p50), sp(x.p75), sp(x.p95), pc(x.loss, 0), rs(x.p5 * V)]) });
  para(`Over one year the simulation gives a ${pc(O.pLoss, 0)} chance of a loss, ${pc(O.pDown10, 0)} of a fall of 10% or more, ${pc(O.pDown20, 0)} of a fall of 20% or more, and ${pc(O.pRf, 0)} of beating the risk-free rate.`);

  // 9 Algo model view
  add({ t: 'sec', title: 'Algo Trader model view' });
  const MV = R.model;
  if (MV) {
    para(`The FinZoid Algo Trader model (gradient-boosted trees on momentum, volatility, trend, volume and market features, retrained every six months) gives each NIFTY 100 stock a probability of beating the median stock over the next ${MV.horizon} trading days. Ranks are published ${MV.delay} trading days late, as of ${longDate(MV.asof)}, like the Algo Trader's open positions. Funds, gold, indices and US stocks are not ranked. ${MV.score != null ? `Weighted by money, the ranked holdings sit at ${pc(MV.score, 0)} of the ranking, covering ${pc(MV.coverage, 0)} of the portfolio.` : 'None of the holdings is ranked.'}`, { noindent: true });
    add({ t: 'table', caption: 'Model rank of each holding', cols: [{ h: 'Holding' }, { h: 'Weight', a: 'r' }, { h: 'Rank', a: 'r' }, { h: 'Fifth' }, { h: 'Probability', a: 'r' }], rows: MV.rows.map((r) => [cut(r.name, 40), pc(r.w), r.cov ? pc(r.rank, 0) : '–', r.cov ? r.qn : 'not ranked', r.cov ? pc(r.p, 1) : '–']) });
    para(`**How reliable is it?** Table {{tab:rec}} shows the out-of-sample record of the ranking from ${MV.from.slice(0, 4)}: each fifth's average ${MV.horizon}-day return against the average stock, and how often its stocks beat the median. The top fifth beat the bottom fifth by ${pc(MV.spread.mean, 2)} per ${MV.horizon} days over ${MV.spread.n} separate periods (t = ${nm(MV.spread.t)})${MV.spread.t < 2 ? ', which is not significant at the usual 5% level' : ''}. The rank correlation with later returns was positive in ${MV.icPos} of ${MV.folds} half-years, averaging ${nm(MV.ic, 3)}. The model view is a weak signal and should be read as one input among many.`);
    add({ t: 'table', caption: 'Out-of-sample record of the model ranking', label: 'rec', cols: [{ h: 'Fifth' }, { h: `${MV.horizon}-day return vs average`, a: 'r' }, { h: 'Beat the median', a: 'r' }], rows: MV.q.map((x) => [{ 5: 'Top', 1: 'Bottom' }[x.q] || String(x.q), sp(x.rel, 2), pc(x.hit, 1)]) });
  } else para('The model scores file was not available when this report was made.', { noindent: true });

  // 10 Signals
  add({ t: 'sec', title: 'Rule signals' });
  if (R.sig) {
    const S = R.sig, G = S.R;
    para(`**Market conditions.** NIFTY 50 is ${sp(G.d200)} from its 200-day average${G.br != null ? `, ${pc(G.br / 100, 0)} of NIFTY 100 stocks are above their own 200-day average` : ''}${G.vix != null ? `, India VIX is ${nm(G.vix, 1)} (higher than on ${pc(G.vixPct, 0)} of days in the past year)` : ''}${G.tone != null ? ` and the five-day news tone is ${nm(G.tone)} on a scale from ${M_}1 to +1` : ''}. Together these read as **${G.label}**.`, { noindent: true });
    para(`**Rules used: ${S.set.name}.** ${S.set.text} Stop-loss ${pc(S.o.stop, 0)} below the buy price; weight limit ${pc(S.o.maxW, 0)}. The most cautious output wins when several rules apply. The last column compares the rule's timing with simply holding over five years (Sharpe ratios, after charges).`);
    add({ t: 'table', caption: 'Rule outputs for each holding', small: true, cols: [{ h: 'Holding' }, { h: 'Price', a: 'r' }, { h: 'vs buy', a: 'r' }, { h: 'Trend' }, { h: 'RSI', a: 'r' }, { h: 'Rules say' }, { h: 'Rule vs hold', a: 'r' }],
      rows: S.rows.map((r) => [cut(r.name, 32), nm(r.px, 2), r.pnl == null ? '–' : sp(r.pnl), r.trend || '–', nm(r.rsi, 0), `**${r.v}**`, r.rec ? `${nm(r.rec.sh)} vs ${nm(r.rec.bh)}` : '–']) });
    add({ t: 'list', items: S.rows.map((r) => mn(`**${r.name}: ${r.v}.** ${r.why.join('; ')}.${r.tax ? ` Tax: ${r.tax}.` : ''}`)) });
  } else para('Signals could not be computed.', { noindent: true });

  // 11 Optimisation
  add({ t: 'sec', title: 'Other mixes of the same holdings' });
  if (R.opt) {
    const sets = { 'Current': R.opt.desc(P.w), ...R.opt.sets };
    para('Table {{tab:mix}} compares the current weights with four mixes of the same holdings. Expected returns are past average returns pulled halfway towards the average of the holdings, because sample means are noisy; minimum risk and risk parity use only the covariance, which is more stable. Optimisers favour whatever did best recently, so the table shows trade-offs, not a recommendation.', { noindent: true });
    const keys = Object.keys(sets);
    add({ t: 'table', caption: 'Weights and expected figures of other mixes', label: 'mix', small: true, cols: [{ h: 'Holding' }, ...keys.map((k) => ({ h: k, a: 'r' }))],
      rows: P.names.map((nme, i) => [cut(nme, 32), ...keys.map((k) => pc(sets[k].w[i], 0))]), total: null,
      after: [['Expected return', ...keys.map((k) => pc(sets[k].ret))], ['Volatility', ...keys.map((k) => pc(sets[k].vol))], ['Sharpe ratio', ...keys.map((k) => nm(sets[k].sharpe))]] });
  } else para('Optimisation needs at least two holdings.', { noindent: true });

  // 12 Alerts
  add({ t: 'sec', title: 'Holdings check' });
  para('Credit, options and news data from the other FinZoid pages, where they exist for a holding: the one-year default probability from the Merton model of the credit project, the implied volatility and its rank over the past year for F&O stocks, and the number and tone of tagged news headlines in the last two weeks.', { noindent: true });
  add({ t: 'table', caption: 'Credit, options and news', small: true, cols: [{ h: 'Holding' }, { h: 'Default prob.', a: 'r' }, { h: 'Option IV', a: 'r' }, { h: 'IV rank', a: 'r' }, { h: 'News (14 days)', a: 'r' }, { h: 'Tone', a: 'r' }],
    rows: R.al.rows.map((r) => [cut(r.name, 36), r.pd == null ? '–' : pc(r.pd, 2), r.iv == null ? '–' : nm(r.iv, 1) + '%', r.rank == null ? '–' : nm(r.rank, 0), String(r.n), r.s == null ? '–' : nm(r.s)]) });
  if (R.al.list.length) add({ t: 'list', items: R.al.list.map((a) => `**${a.name}:** ${a.text}.`) });
  else para('No alerts: no credit warnings, unusual option volatility or clearly negative news for these holdings.');

  // 13 Decisions
  add({ t: 'sec', title: 'Decision list', label: 'dec' });
  para(`Table {{tab:dec}} gathers every item raised by the checks above, most urgent first: **act** means a rule asks for an exit or flags a credit warning; **review** covers trims, concentration and risk flags; **note** covers the model view, tax dates and the optimiser. Grades in Table {{tab:card}}: Return is Good when the CAGR beats the NIFTY 50 by more than one point a year and Weak when it trails by more than one; the risk-adjusted grade compares Sharpe ratios with a band of 0.1; Downside uses down-market capture (Good below 90%, Weak above 105%); Diversification counts effective holdings (Good from 6, Weak below 4); the model view uses the weighted rank (Good from 60%, Weak below 40%); the outlook uses the chance of a loss (Good below 25%, Weak from 40%).`, { noindent: true });
  if (R.dec.length) add({ t: 'table', caption: 'Decision list', label: 'dec', small: true, cols: [{ h: 'Priority' }, { h: 'Check' }, { h: 'Holding', w: 0.2 }, { h: 'What the rules say', w: 0.5 }], rows: R.dec.map((d) => [['', '**Act**', 'Review', 'Note'][d.pri], d.area, cut(d.who, 34), mn(d.text)]) });
  else para('No rule asks for action on this portfolio.');

  // Score out of 10
  if (R.score) {
    const S = R.score, f1 = (v) => (v == null ? '–' : v.toFixed(1));
    add({ t: 'sec', title: 'FinZoid score', label: 'score' });
    para(`All the models above are combined into two scores out of 10. The **long-term score** (${f1(S.long.score)}, ${S.bands.long.toLowerCase()}) judges the quality of the mix over its whole history: return against the NIFTY 50, return for the risk taken, downside, diversification, consistency and liquidity. The **short-term score** (${f1(S.short.score)}, ${S.bands.short.toLowerCase()}) judges the next few weeks to months: the stock-ranking model, rule signals, recent momentum, the one-year simulation, current volatility, the VaR backtest, news sentiment, market conditions and credit warnings. The overall score, 60% long term and 40% short term, is **${f1(S.overall)} out of 10** (${S.bands.overall.toLowerCase()}).`, { noindent: true });
    para('Each part earns points on a straight line between a poor level (no points) and a strong level (full points), shown in the last column; the weights are the maximum points. The levels are fixed yardsticks for Indian equity portfolios, chosen by judgement and applied the same way to every portfolio; for reference, the NIFTY 50 index on its own scores 4.1 for the long term over January 2015 to December 2026, and the NIFTYBEES ETF, which also earns dividends, 5.2. Bands: 8 or more excellent, 6.5 to 8 good, 5 to 6.5 fair, 3.5 to 5 weak, below 3.5 poor.');
    for (const [key, cap, lab] of [['long', 'Long-term score', 'scl'], ['short', 'Short-term score', 'scs']]) {
      const T = S[key];
      add({ t: 'table', caption: `${cap}: ${f1(T.score)} out of 10`, label: lab, small: true, cols: [{ h: 'Area' }, { h: 'Measure', w: 0.24 }, { h: 'Value', w: 0.2 }, { h: 'Points', a: 'r' }, { h: 'Scale', w: 0.24 }],
        rows: T.parts.map((x) => [x.area, x.name, mn(x.val), x.pts == null ? 'not measured' : `${f1(x.pts)} of ${f1(x.max)}`, x.rule.replace(/−/g, M_)]), total: ['Total', '', '', `${f1(T.score)} of 10`, ''] });
      if (T.missing.length) para(`Not measured for this portfolio: ${T.missing.join(', ').toLowerCase()}. Their weight is shared over the other parts.`, { small: true });
    }
    para(`**Strongest parts:** ${S.strong.long.map((x) => x.name.toLowerCase()).join(', ')} (long term); ${S.strong.short.map((x) => x.name.toLowerCase()).join(', ')} (short term). **Weakest parts:** ${S.weak.long.map((x) => x.name.toLowerCase()).join(', ')} (long term); ${S.weak.short.map((x) => x.name.toLowerCase()).join(', ')} (short term). The score summarises past behaviour and current model readings; it is not a forecast or a recommendation.`);
  }

  // 14 Method
  add({ t: 'sec', title: 'Data and method' });
  para('**Data.** Indian stock and index prices are daily closes from Yahoo Finance, adjusted for splits and dividends; mutual funds use the daily NAV from AMFI; US stocks are converted to rupees with each day\'s USD/INR rate. Days are NSE trading days on which every holding has a price; a fund NAV missing on a holiday is carried for up to three days. Credit, option and news data come from the FinZoid pipelines described on the website.', { noindent: true });
  para('**Method.** Returns are simple daily returns of a mix rebalanced to constant weights every day. Annual figures use 252 trading days. Regression figures (beta, alpha, R²) use ordinary least squares on daily returns; market scenarios use weekly returns. All calculations run in the browser on the reader\'s device; nothing about the portfolio is sent anywhere.');
  para('**Limits.** Every figure looks backwards. A short or mostly rising history makes a portfolio look better than it may be. Taxes, exit loads and brokerage are left out except where stated. Rule outputs (Add, Hold, Watch, Trim, Exit) are the mechanical results of the rules described, applied to public data; they are not research or advice, and FinZoid is not registered with SEBI as an investment adviser or research analyst.');

  // Appendix
  add({ t: 'appendix' });
  add({ t: 'sec', title: 'Definitions' });
  add({ t: 'defs', items: ROWS.filter((r) => r[4]).map((r) => [r[1], r[4].replace(/ - /g, ` ${M_} `)]) });
  para('FinZoid by Sumukha', { noindent: true, small: true });
  // number tables, figures and sections in order, then fill the {{tab:x}}, {{fig:x}} and {{sec:x}} references
  const num = {}; let nt = 0, nf = 0, ns = 0, app = false;
  for (const b of B) {
    if (b.t === 'appendix') app = true;
    if (b.t === 'table') { b.n = ++nt; if (b.label) num['tab:' + b.label] = nt; }
    if (b.t === 'fig') { b.n = ++nf; if (b.label) num['fig:' + b.label] = nf; }
    if (b.t === 'sec' && !app) { b.n = ++ns; if (b.label) num['sec:' + b.label] = ns; }
  }
  const fill = (t) => (typeof t === 'string' ? t.replace(/\{\{(\w+:\w+)\}\}/g, (_, k) => String(num[k] ?? '?')) : t);
  for (const b of B) { if (b.text) b.text = fill(b.text); if (b.items) b.items = b.items.map((x) => (Array.isArray(x) ? x.map(fill) : fill(x))); }
  return { blocks: B, meta: { title: 'Portfolio Report', date: R.date } };
}

function drawdown(g) { let pk = -Infinity; return g.map((v) => { pk = Math.max(pk, v); return v / pk - 1; }); }
