// Portfolio Lab: Outlook (Algo model view, one-year outlook, market scenarios, sector mix) and Decisions
// (scorecard and one list from every check). Outputs follow the rules stated with them; not advice.
import { h, panel, kpis, table, read, chartBox, button } from '../lib/ui.js';
import { draw, line, bars, withAlpha, hline } from '../lib/chart.js';
import { pct, spct, rs, fmt } from '../lib/format.js';
import { modelView, outlook, scenarios, sectors } from '../lib/panalysis.js';
import { collect } from '../lib/preport.js';

export async function outlookTab(root, P, c, { getLab }) {
  const V = getLab().value || 1000000;
  const [MV, S] = await Promise.all([modelView(P), scenarios(P)]);
  const O = outlook(P), sec = sectors(P);
  const y1 = O.at.find((x) => x.m === 12);
  const k = kpis([
    { l: 'Algo model, weighted rank', v: MV && MV.score != null ? pct(MV.score, 0) : '–', d: MV ? `on ${pct(MV.coverage, 0)} of the money · as of ${MV.asof}` : 'scores not available', tone: MV && MV.score != null ? (MV.score >= 0.6 ? 'pos' : MV.score < 0.4 ? 'neg' : '') : '' },
    { l: 'One year, middle outcome', v: spct(y1.p50, 1), d: `${spct(y1.p5, 0)} to ${spct(y1.p95, 0)} (5% to 95%)` },
    { l: 'Chance of a loss in a year', v: pct(O.pLoss, 0), d: `fall of 20% or more: ${pct(O.pDown20, 0)}`, tone: O.pLoss > 0.4 ? 'neg' : O.pLoss < 0.25 ? 'pos' : '' },
    { l: 'Volatility now', v: pct(O.volNow), d: `${O.model}; long-run ${pct(O.volLR)}` },
    { l: 'Beat the risk-free rate', v: pct(O.pRf, 0), d: `chance of more than ${pct(0.065, 1)} in a year` },
  ]);

  // model view
  const pM = panel({ title: 'Algo Trader model: view of each holding', sub: MV ? `Rank among ${MV.n} NIFTY 100 stocks · as of ${MV.asof} (${MV.delay} trading days late)` : 'Not available', span: 7, flush: true });
  if (MV) pM.body.append(table({ columns: [
    { key: 'name', label: 'Holding', fmt: (v, r) => (r.cov ? h('a', { href: `#/stock/quote?s=${encodeURIComponent(r.id)}` }, v) : v) },
    { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v, 0) },
    { key: 'rank', label: 'Rank', num: true, fmt: (v, r) => (r.cov ? pct(v, 0) : '–') },
    { key: 'qn', label: 'Fifth', fmt: (v, r) => (r.cov ? v : 'not ranked'), cls: (v, r) => (r.cov ? (r.q >= 4 ? 'pos' : r.q <= 2 ? 'neg' : '') : 'faint') },
    { key: 'p', label: 'Model probability', num: true, fmt: (v, r) => (r.cov ? pct(v, 1) : '–') },
    { key: 'rel', label: 'That fifth, past 5 days vs average', num: true, fmt: (v, r) => (r.cov ? spct(v, 2) : '–'), cls: (v, r) => (r.cov ? (v >= 0 ? 'pos' : 'neg') : '') }],
    rows: MV.rows, maxHeight: 0, initialSort: ['w', -1] }));
  else pM.body.append(read('The model scores file has not been published yet.'));
  const pQ = panel({ title: 'How the ranking did out of sample', sub: MV ? `Average 5-day return vs the average stock, by fifth, ${MV.from.slice(0, 4)} onwards` : '', span: 5 }), cQ = chartBox(); pQ.body.append(cQ);

  // outlook
  const pF = panel({ title: 'One-year outlook for Rs 100', sub: `${O.nBlocks.toLocaleString('en-IN')} real 21-day returns of this mix, rescaled to the ${O.model} volatility forecast, 5,000 paths`, span: 7 }), cF = chartBox('tall'); pF.body.append(cF);
  const pT = panel({ title: 'Range of outcomes', sub: `On ${rs(V)}`, span: 5, flush: true });
  pT.body.append(table({ columns: [{ key: 'm', label: 'After', fmt: (v) => `${v} month${v > 1 ? 's' : ''}` }, { key: 'p5', label: 'Bad (5%)', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'p50', label: 'Middle', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'p95', label: 'Good (95%)', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'loss', label: 'Chance of loss', num: true, fmt: (v) => pct(v, 0) }, { key: 'rs', label: 'Bad case, Rs', num: true, fmt: (v) => rs(v) }],
    rows: O.at.map((x) => ({ ...x, rs: x.p5 * V })), maxHeight: 0 }));

  // scenarios and mix
  const pS = panel({ title: 'Market scenarios', sub: 'Weekly regression of the portfolio on each market over the history window', span: 7, flush: true });
  pS.body.append(table({ columns: [{ key: 'sc', label: 'Scenario' }, { key: 'beta', label: 'Sensitivity (beta)', num: true, fmt: (v) => fmt(v, 2) }, { key: 'r2', label: 'R²', num: true, fmt: (v) => pct(v, 0) }, { key: 't', label: 't', num: true, fmt: (v) => fmt(v, 1) },
    { key: 'port', label: 'Portfolio', num: true, fmt: (v) => spct(v, 1), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'rs', label: 'Rs', num: true, fmt: (v) => rs(v) }],
    rows: S.map((x) => ({ ...x, sc: `${x.name} ${spct(x.shock, 0)}`, rs: x.port * V })), maxHeight: 0 }));
  const pX = panel({ title: 'Mix by sector and asset type', span: 5 }), cX = chartBox(); pX.body.append(cX);

  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pM.el, pQ.el, pF.el, pT.el, pS.el, pX.el,
    h('div', { class: 's12' }, read(
      MV ? `<b>Algo model.</b> Gradient-boosted trees trained on momentum, volatility, trend, volume and market features (see <a href="#/algo">Algo Trader</a>) give each NIFTY 100 stock a probability of beating the median stock over the next ${MV.horizon} trading days. Ranks are shown ${MV.delay} trading days late, like the Algo Trader's open positions, so they describe the recent past. Since ${MV.from.slice(0, 4)}, the top fifth beat the bottom fifth by ${(MV.spread.mean * 100).toFixed(2)}% per ${MV.horizon} days on average over ${MV.spread.n} separate periods (t = ${MV.spread.t.toFixed(2)}${MV.spread.t < 2 ? ', not significant at the usual 5% level' : ''}); the rank correlation with later returns was positive in ${MV.icPos} of ${MV.folds} half-years, averaging ${MV.ic.toFixed(3)}. Treat the model view as a weak signal.` : '',
      `<b>Outlook.</b> Each simulated month draws one real 21-day return of this mix from the chosen history, centres it, and scales it to the ${O.model} variance forecast for that month, so today's volatility (${pct(O.volNow)}) fades towards the long-run level (${pct(O.volLR)}). The drift is half the past average return (${pct(O.pastDrift, 1)} a year) plus half the risk-free rate, giving ${pct(O.drift, 1)} a year, because past averages are a poor guide to future returns. This is a range of what could happen under these assumptions, not a forecast of what will.`,
      '<b>Scenarios.</b> Each line uses one market at a time; the sensitivity already includes what the other markets usually do alongside it. A low R² means that market explains little of the portfolio\'s moves, so the estimate is weak. Weekly data avoids the gap between Indian and US closing times.'))));

  if (MV) {
    draw(cQ, [bars(MV.q.map((x) => x.q === 1 ? 'Bottom' : x.q === 5 ? 'Top' : String(x.q)), MV.q.map((x) => x.rel * 100), '5-day return vs average, %', MV.q.map((x) => (x.rel >= 0 ? c.pos : c.neg)))], { yaxis: { title: { text: '% per 5 days' }, zeroline: true }, xaxis: { type: 'category', title: { text: 'Fifth of the model ranking' } }, showlegend: false, shapes: [hline(0, c.line2)] });
  } else cQ.append(read('–'));
  const x = Array.from({ length: O.months + 1 }, (_, i) => i);
  const b = O.band.map((a) => a.map((v) => v * 100));
  draw(cF, [line(x, b[4], '95%', withAlpha(c.pos, 0.5), { line: { width: 0.8, color: withAlpha(c.pos, 0.6) } }), line(x, b[0], '5%', withAlpha(c.neg, 0.5), { fill: 'tonexty', fillcolor: withAlpha(c.accent, 0.08), line: { width: 0.8, color: withAlpha(c.neg, 0.6) } }),
    line(x, b[3], '75%', withAlpha(c.accent, 0.4), { line: { width: 0.6, color: withAlpha(c.accent, 0.4) } }), line(x, b[1], '25%', withAlpha(c.accent, 0.4), { fill: 'tonexty', fillcolor: withAlpha(c.accent, 0.18), line: { width: 0.6, color: withAlpha(c.accent, 0.4) } }),
    line(x, b[2], 'Middle', c.accent)], { xaxis: { title: { text: 'Months ahead' } }, yaxis: { title: { text: 'Value of Rs 100' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 }, shapes: [hline(100, c.text2, 'dot')] });
  draw(cX, [bars(sec.map((s) => s.w * 100), sec.map((s) => s.k), 'Weight %', c.accent, { orientation: 'h' })], { xaxis: { title: { text: '% of the portfolio' } }, yaxis: { autorange: 'reversed' }, showlegend: false, margin: { l: 170 } });
}

const PRI = { 1: 'Act under the rules', 2: 'Review', 3: 'Note' };
const LINK = { signals: 'Signals', risk: 'Risk and VaR', outlook: 'Outlook', perf: 'Performance', opt: 'Optimise', intel: 'Holdings check' };

export async function decisionsTab(root, P, c, { getLab }) {
  const R = await collect(P, getLab());
  const n = (p) => R.dec.filter((d) => d.pri === p).length;
  const k = kpis([
    { l: 'Act under the rules', v: String(n(1)), d: 'exits, stop-losses, credit warnings', tone: n(1) ? 'neg' : 'pos' },
    { l: 'Review', v: String(n(2)), d: 'trims, concentration, risk flags', tone: n(2) ? 'warn' : '' },
    { l: 'Notes', v: String(n(3)), d: 'model view, tax dates, optimiser' },
    { l: 'Market', v: R.sig ? R.sig.R.label : '–', d: R.sig ? `NIFTY ${spct(R.sig.R.d200, 1)} vs its 200-day average` : '', tone: R.sig ? (R.sig.R.label === 'Risk-on' ? 'pos' : R.sig.R.label === 'Risk-off' ? 'neg' : '') : '' },
  ]);
  const pC = panel({ title: 'Scorecard', sub: 'Each line against the yardstick shown', span: 12, flush: true });
  pC.body.append(table({ columns: [{ key: 0, label: 'Area' }, { key: 1, label: 'Grade', cls: (v) => (v === 'Good' ? 'pos strong' : v === 'Weak' ? 'neg strong' : 'warn strong') }, { key: 2, label: 'Based on' }], rows: R.card, maxHeight: 0 }));
  const pD = panel({ title: 'Decision list', sub: `${R.dec.length} items from every check, most urgent first`, span: 12, flush: true, cls: 'wrapcells',
    actions: [h('a', { href: '#/plab/report', class: 'btn sm primary' }, 'Download the full report')] });
  pD.body.append(table({ columns: [{ key: 'pri', label: 'Priority', fmt: (v) => PRI[v], cls: (v) => (v === 1 ? 'neg strong' : v === 2 ? 'warn' : 'faint') }, { key: 'area', label: 'Check' }, { key: 'who', label: 'Holding' }, { key: 'text', label: 'What the rules say', nosort: true },
    { key: 'link', label: 'See', nosort: true, fmt: (v) => h('a', { href: `#/plab/${v}` }, LINK[v] || v) }], rows: R.dec, maxHeight: 0 }));
  if (!R.dec.length) pD.body.append(read('No item: no rule asks for action on this portfolio today.'));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pC.el, pD.el, h('div', { class: 's12' }, read(
    `Signals use the <b>${R.sig ? R.sig.set.name : 'trend'}</b> rules with a ${pct(R.sig ? R.sig.o.stop : 0.15, 0)} stop-loss and a ${pct(R.sig ? R.sig.o.maxW : 0.25, 0)} weight limit (change them on the <a href="#/plab/signals">Signals</a> tab). Grades: Return is Good when CAGR beats NIFTY 50 by more than 1 point a year and Weak when it trails by more than 1; risk-adjusted return compares Sharpe ratios with a 0.1 band; Downside uses down-market capture (Good below 90%, Weak above 105%); Diversification counts effective holdings (Good from 6, Weak below 4); the model view uses the weighted rank (Good from 60%, Weak below 40%); the outlook uses the chance of a loss (Good below 25%, Weak from 40%).`,
    'Every line is the mechanical result of a rule applied to public data. None of it is research or advice, and FinZoid is not registered with SEBI as an investment adviser or research analyst.'))));
}
