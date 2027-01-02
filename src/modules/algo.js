// Algo Trader: an ML stock-selection system with news sentiment and risk management, backtested walk-forward and
// paper-traded live every evening. Data from scripts/build_algo.py (public/data/insights/algo/).
import { h, panel, kpis, table, read, chartBox, seg } from '../lib/ui.js';
import { draw, colors, line, bars, hline } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, spct, rs, fmt } from '../lib/format.js';
import { ready as liveReady, liveData, quote, timeLabel } from '../lib/live.js';

export const meta = {
  title: 'Algo Trader',
  sub: 'Test 18 trading strategies, 17 of them from published research, on NIFTY 100 stocks with your own settings, compare them, and follow a machine-learning system with risk rules. Paper money only.',
  tabs: [['lab', 'Strategy lab'], ['compare', 'Compare strategies'], ['results', 'ML system backtest'], ['live', 'Live paper trading'], ['model', 'The model'], ['how', 'How it works']],
};

const COL = (c) => ({ 'ML + risk management': c.accent, 'ML only': c.neg, 'Momentum 12-1 + risk management': c.c[2], 'NIFTY 50': c.c[0], 'Equal-weight NIFTY 100': c.muted });

export async function render(root, tab) {
  const c = colors();
  if (tab === 'lab' || !tab) return (await import('./algo_lab.js')).labTab(root);
  if (tab === 'compare') return (await import('./algo_lab.js')).compareTab(root);
  if (tab === 'live') return live(root, c);
  const B = await load('insights/algo/backtest');
  if (tab === 'model') return model(root, B, c);
  if (tab === 'how') return how(root, B);
  return results(root, B, c);
}

function results(root, B, c) {
  const S = B.stats, m = S['ML + risk management'], mo = S['Momentum 12-1 + risk management'], n = S['NIFTY 50'], mlo = S['ML only'];
  const icPos = B.folds.filter((f) => f.ic > 0).length, icMean = B.folds.reduce((a, f) => a + f.ic, 0) / B.folds.length;
  root.append(h('div', { class: 'algo-finding' }, h('div', { class: 'faint' }, 'The finding'),
    h('p', { html: `The model's predictions are real but weak: its ranking of stocks was right more often than chance in <b>${icPos} of ${B.folds.length}</b> half-years (average rank correlation ${fmt(icMean, 3)}). The signal lasts about a week, so it needs heavy trading, and Indian costs (STT is 0.1% on each side) take <b>${pct(m.cost_yr)} a year</b>. A slow 12-1 momentum rule with the same risk management trades ${fmt(m.turnover_yr / mo.turnover_yr, 0)} times less and did better. Risk management roughly halved the worst fall of the raw ML strategy, from ${pct(mlo.mdd, 0)} to ${pct(m.mdd, 0)}.` })));
  const k = kpis([
    { l: 'ML + risk, return a year', v: pct(m.cagr), d: `NIFTY 50 ${pct(n.cagr)}`, tone: m.cagr >= n.cagr ? 'pos' : 'neg' },
    { l: 'Sharpe ratio', v: fmt(m.sharpe), d: `NIFTY ${fmt(n.sharpe)} · momentum ${fmt(mo.sharpe)}` },
    { l: 'Worst fall', v: pct(m.mdd), d: `NIFTY ${pct(n.mdd)}`, tone: 'neg' },
    { l: 'Alpha a year', v: spct(m.alpha), d: `t = ${fmt(m.alpha_t)}${Math.abs(m.alpha_t) < 2 ? ', not significant' : ''}` },
    { l: 'Turnover and cost', v: `${fmt(m.turnover_yr, 0)}× a year`, d: `${pct(m.cost_yr)} a year lost to costs` },
  ]);
  const scale = seg({ options: [['log', 'Log scale'], ['linear', 'Linear']], value: 'log', onChange: (v) => paint(v) });
  const p1 = panel({ title: 'Growth of Rs 1, walk-forward backtest', sub: `${B.from} to ${B.to} · out-of-sample only`, span: 12, actions: [scale] });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'All strategies', span: 12, flush: true });
  p2.body.append(table({ columns: [{ key: 'k', label: 'Strategy' }, { key: 'cagr', label: 'CAGR', num: true, fmt: (v) => pct(v) }, { key: 'vol', label: 'Volatility', num: true, fmt: (v) => pct(v) }, { key: 'sharpe', label: 'Sharpe', num: true, fmt: (v) => fmt(v) },
    { key: 'psr', label: 'Prob. Sharpe > 0', num: true, tip: 'Probabilistic Sharpe ratio (Bailey and Lopez de Prado 2012)', fmt: (v) => pct(v, 0) }, { key: 'mdd', label: 'Worst fall', num: true, fmt: (v) => pct(v) },
    { key: 'beta', label: 'Beta', num: true, fmt: (v) => fmt(v) }, { key: 'alpha', label: 'Alpha', num: true, fmt: (v) => spct(v) }, { key: 'alpha_t', label: 'Alpha t', num: true, fmt: (v) => fmt(v) },
    { key: 'turnover_yr', label: 'Turnover', num: true, fmt: (v) => (v == null ? '–' : fmt(v, 1) + '×') }, { key: 'cost_yr', label: 'Costs a year', num: true, fmt: (v) => (v == null ? '–' : pct(v)) }],
    rows: Object.entries(S).map(([k, v]) => ({ k, ...v })), maxHeight: 0 }));
  const p3 = panel({ title: 'Exposure of ML + risk management', sub: 'Share of money in stocks; the rest earns 6.5% in cash', span: 6 }), c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Calendar years', span: 6 }), c4 = chartBox(); p4.body.append(c4);
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), p1.el, p2.el, p3.el, p4.el,
    h('div', { class: 's12' }, read(
      '<b>Read this before trusting any number.</b> The stock list is today\'s NIFTY 100, so companies that were dropped from the index after doing badly are missing (survivorship bias). This flatters every strategy, and most of all the equal-weight NIFTY 100 line. Dividends are included through adjusted prices; taxes are not. Every number is from paper trading on past data.',
      'No part of this page is a recommendation. Live positions are shown only after a delay. See <a href="#/algo/how">How it works</a>.',
      '<b>Use the model on your own portfolio.</b> The Portfolio page shows this model\'s rank for every NIFTY 100 stock you hold, with the same delay, on its <a href="#/plab/outlook">Outlook</a> and <a href="#/plab/signals">Signals</a> tabs, and lists it in the <a href="#/plab/actions">Decisions</a> tab and the <a href="#/plab/report">PDF report</a>.'))));
  const paint = (type) => draw(c1, Object.entries(B.curves).map(([k, v]) => line(B.d, v, k, COL(c)[k], { line: { width: k.startsWith('ML +') ? 2.4 : 1.4, color: COL(c)[k] } })),
    { yaxis: { type, title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 } });
  paint('log');
  draw(c3, [line(B.d, B.gross.map((g) => g * 100), 'Exposure %', c.accent, { fill: 'tozeroy', fillcolor: c.accent + '22' })], { yaxis: { range: [0, 105], title: { text: '%' } }, showlegend: false });
  const yrs = Object.keys(B.years['NIFTY 50']);
  draw(c4, ['ML + risk management', 'Momentum 12-1 + risk management', 'NIFTY 50'].map((k) => bars(yrs, yrs.map((y) => (B.years[k][y] ?? 0) * 100), k, COL(c)[k])), { barmode: 'group', yaxis: { title: { text: '%' } }, legend: { orientation: 'h', y: -0.2 } });
}

function model(root, B, c) {
  const p1 = panel({ title: 'Out-of-sample skill in each half-year', sub: 'Rank correlation between predictions and the next 5-day returns', span: 7 }), c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'What the model uses', sub: 'Drop in AUC when a feature is shuffled (last finished half-year)', span: 5 }), c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'Folds', span: 12, flush: true });
  p3.body.append(table({ columns: [{ key: 'from', label: 'Test from' }, { key: 'to', label: 'to' }, { key: 'n_train', label: 'Training rows', num: true, fmt: (v) => v.toLocaleString('en-IN') }, { key: 'auc', label: 'AUC', num: true, fmt: (v) => fmt(v, 3) }, { key: 'ic', label: 'Rank IC', num: true, fmt: (v) => fmt(v, 3), cls: (v) => (v > 0 ? 'pos' : 'neg') }], rows: B.folds, maxHeight: 0 }));
  root.append(h('div', { class: 'grid' }, p1.el, p2.el, p3.el, h('div', { class: 's12' }, read(
    'An AUC of 0.5 is a coin flip; stock-return models with 0.51 to 0.53 out of sample are normal and can still be useful, because the edge is applied to hundreds of decisions. A rank IC (Spearman correlation) of 0.02 to 0.05 is in the range reported for daily equity signals.',
    'Each half-year was predicted by a model trained only on earlier data, with a 6-day gap so that overlapping labels cannot leak.'))));
  draw(c1, [bars(B.folds.map((f) => f.from.slice(0, 7)), B.folds.map((f) => f.ic), 'Rank IC', B.folds.map((f) => (f.ic > 0 ? c.pos : c.neg)))], { yaxis: { title: { text: 'Rank IC' } }, shapes: [hline(0, c.line2)], showlegend: false });
  const imp = (B.importance || []).slice().reverse();
  draw(c2, [bars(imp.map((x) => x[1]), imp.map((x) => LABEL[x[0]] || x[0]), 'AUC drop', c.accent, { orientation: 'h' })], { margin: { l: 170 }, showlegend: false, xaxis: { title: { text: 'AUC drop' } } });
}
const LABEL = { mom5: '5-day momentum', mom21: '1-month momentum', mom63: '3-month momentum', mom126: '6-month momentum', mom12_1: '12-1 month momentum', vol21: '1-month volatility', vol63: '3-month volatility', vratio: 'Volatility ratio 1m/3m', hi52: 'Distance from 52-week high', ma50: 'vs 50-day average', ma200: 'vs 200-day average', atr: 'Daily range (ATR %)', rev1: 'Yesterday\'s return', rsi: 'RSI (14)', volz: 'Volume surprise', beta: 'Beta (63 days)', m_ret5: 'NIFTY 5-day return', m_ret21: 'NIFTY 1-month return', m_vol21: 'NIFTY volatility', vix: 'India VIX', vix_ch5: 'VIX 5-day change', breadth: 'Market breadth' };

async function live(root, c) {
  const [L] = await Promise.all([load('insights/algo/live'), liveReady()]);
  // books marked at today's delayed prices (totals only; the positions stay hidden for the delay)
  const LQ = liveData(), nq = quote('NIFTY50');
  const mark = LQ && LQ.algo && LQ.in && LQ.in.date > L.last && LQ.algo.with_news ? LQ.algo : null;
  const bk = L.books, a = bk.with_news, b = bk.no_news;
  const last = (B) => B.eq[B.eq.length - 1];
  const val = (B) => last(B)[1];
  const n0 = L.nifty[0] ? L.nifty[0][1] : null, n1 = L.nifty.length ? L.nifty[L.nifty.length - 1][1] : null;
  const k = kpis([
    { l: 'With news filter', v: rs(val(a)), d: spct(val(a) / L.cash0 - 1, 2) + ` · in stocks ${pct(last(a)[2], 0)}`, tone: val(a) >= L.cash0 ? 'pos' : 'neg' },
    { l: 'Without news filter', v: rs(val(b)), d: spct(val(b) / L.cash0 - 1, 2) + ` · in stocks ${pct(last(b)[2], 0)}`, tone: val(b) >= L.cash0 ? 'pos' : 'neg' },
    { l: 'NIFTY 50 since start', v: n0 && n1 ? spct(n1 / n0 - 1, 2) : '–', d: `started ${L.start}` },
    { l: 'Trading days so far', v: String(a.eq.length), d: `last update ${L.last}` },
    { l: 'Market regime', v: L.regime.nifty_above_200d ? 'Uptrend' : 'Below 200-day', d: `India VIX ${fmt(L.regime.vix, 1)}` },
  ]);
  const kLive = mark ? kpis([
    { l: `With news filter, today ${timeLabel(nq ? nq.ts : 0, 'in')}`, v: rs(mark.with_news.value), d: spct(mark.with_news.chg, 2) + ' today', tone: mark.with_news.chg >= 0 ? 'pos' : 'neg' },
    { l: 'Without news filter, today', v: mark.no_news ? rs(mark.no_news.value) : '–', d: mark.no_news ? spct(mark.no_news.chg, 2) + ' today' : '', tone: mark.no_news && mark.no_news.chg >= 0 ? 'pos' : 'neg' },
    { l: 'NIFTY 50 today', v: nq ? fmt(nq.p, 2) : '–', d: nq ? spct(nq.p / nq.prev - 1, 2) : '', tone: nq && nq.p >= nq.prev ? 'pos' : 'neg' },
  ]) : null;
  const p1 = panel({ title: 'Live paper-trading books, Rs 10 lakh each', sub: 'Updated every weekday evening, never edited', span: 12 }), c1 = chartBox('tall'); p1.body.append(c1);
  const pos = (B, title) => {
    const p = panel({ title, sub: B.hidden ? `${B.hidden} newer position${B.hidden > 1 ? 's' : ''} shown after ${L.delay} trading days` : `Shown ${L.delay} trading days after entry`, span: 6, flush: true });
    p.body.append(B.open.length ? table({ columns: [{ key: 'n', label: 'Company' }, { key: 'sec', label: 'Sector' }, { key: 'in', label: 'Bought' }, { key: 'pin', label: 'Price', num: true, fmt: (v) => fmt(v, 2) }], rows: B.open, maxHeight: 0 }) : read(B.hidden ? 'All current positions are newer than the display delay.' : 'No positions yet. The first trades fill at the close after the start date.'));
    return p.el;
  };
  const tr = panel({ title: 'Closed trades', span: 12, flush: true });
  const trades = [...a.trades.map((t) => ({ ...t, b: 'With news' })), ...b.trades.map((t) => ({ ...t, b: 'Without news' }))].sort((x, y) => (x.out < y.out ? 1 : -1));
  tr.body.append(trades.length ? table({ columns: [{ key: 'b', label: 'Book' }, { key: 't', label: 'Stock' }, { key: 'in', label: 'In' }, { key: 'out', label: 'Out' }, { key: 'ret', label: 'Return after costs', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') }, { key: 'why', label: 'Exit' }], rows: trades, maxHeight: 420 }) : read('No closed trades yet. Positions are reviewed every 5 trading days.'));
  const lg = panel({ title: 'Risk decisions', sub: 'What the filters removed at each rebalance', span: 12, flush: true });
  lg.body.append(L.log.length ? table({ columns: [{ key: 'd', label: 'Date' }, { key: 'gross', label: 'Exposure', num: true, fmt: (v) => pct(v, 0) }, { key: 'skipped_news', label: 'Skipped for negative news', fmt: (v) => (v.length ? v.join(', ') : 'none') }, { key: 'skipped_credit', label: 'Skipped for credit risk', fmt: (v) => (v.length ? v.join(', ') : 'none') }], rows: L.log.slice().reverse(), maxHeight: 0 }) : read('No rebalance yet.'));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), kLive ? h('div', { class: 's12' }, h('div', { class: 'faint', style: { fontSize: '13px', margin: '2px 0 6px', fontWeight: 600 } }, 'Marked at delayed intraday prices, totals only'), kLive) : null, p1.el, pos(a, 'Positions, with news filter'), pos(b, 'Positions, without news filter'), tr.el, lg.el,
    h('div', { class: 's12' }, read(
      'Two identical books run side by side. One also skips companies with two or more clearly negative company-specific headlines in the last three days (FinBERT score below −0.5 and five-day average below −0.3) and nudges the ranking by recent sentiment; the other ignores news. Both skip companies on the credit watch\'s high-risk list. The gap between them is the live test of whether news sentiment helps, which could not be backtested because the news archive only starts in November 2026.',
      'This is a research record with paper money, not advice. Positions appear only after a delay so the page cannot be used as a tip sheet.'))));
  const D = a.eq.map((e) => e[0]);
  const tr2 = [line(D, a.eq.map((e) => e[1]), 'With news filter', c.accent), line(D, b.eq.map((e) => e[1]), 'Without news filter', c.c[2])];
  if (n0) tr2.push(line(L.nifty.map((x) => x[0]), L.nifty.map((x) => L.cash0 * x[1] / n0), 'NIFTY 50 (same Rs 10 lakh)', c.c[0], { line: { width: 1.2, dash: 'dot', color: c.c[0] } }));
  if (D.length < 3) {
    c1.replaceWith(h('div', { class: 'pt-empty' }, h('h4', {}, `Started on ${D[0] || L.start || 'the first evening'}.`),
      h('p', {}, `Both books began with Rs 10 lakh. The chart appears after three evenings of results, so a single day's move is not drawn as a trend. Values so far are in the figures above.`)));
  } else {
    // keep a sensible scale while the books have barely moved
    const vals = [...a.eq, ...b.eq].map((e) => e[1]), lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max((hi - lo) * 0.15, L.cash0 * 0.005);
    draw(c1, tr2, { yaxis: { title: { text: 'Rs' }, range: [lo - pad, hi + pad] }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 } });
  }
}

function how(root, B) {
  const s = B.settings;
  const p = panel({ title: 'How the system works', span: 12 });
  p.body.append(read(
    '<b>1. Data.</b> Daily prices of the 100 NIFTY 100 stocks since 2015 (adjusted for splits and dividends), NIFTY 50, India VIX, and FinBERT sentiment scores of company headlines from the News page.',
    `<b>2. Features.</b> For each stock and day: momentum over 5 days to 12 months, volatility and its change, RSI, distance from the 52-week high, position against the 50 and 200-day averages, daily range, volume surprise, beta and yesterday's return, each ranked against the other stocks that day. Market features: NIFTY returns and volatility, VIX and its change, and breadth.`,
    `<b>3. Target.</b> Will the stock beat the median NIFTY 100 stock over the next ${s.horizon} trading days, counted from the day after the decision?`,
    '<b>4. Model.</b> Gradient-boosted decision trees, retrained every half-year on all earlier data (walk-forward), with a 6-day gap before each test period so overlapping targets cannot leak into training.',
    `<b>5. Portfolio.</b> Every ${s.rebalance} trading days, hold the ${s.topk} stocks with the highest predicted chance of beating the median. Holdings that still rank in the top 25 are kept and small changes are skipped, to save costs.`,
    `<b>6. Risk management.</b> Weights inversely proportional to volatility; at most ${pct(s.cap, 0)} in one stock and ${pct(s.sector_cap, 0)} in one sector; total exposure scaled so expected volatility is about ${pct(s.vol_target, 0)} a year; half exposure when NIFTY is below its 200-day average or the book is more than 15% below its peak; a stop-loss 3 daily ranges below the entry price. Companies on the credit watch high-risk list are excluded.`,
    `<b>7. Execution and costs.</b> Decisions are made after the close and filled at the next day's close. Each trade pays ${pct(s.cost_side, 2)} (STT 0.1%, stamp duty, exchange and SEBI fees with GST, and 0.05% slippage). Brokerage is zero, as with discount brokers for delivery trades.`,
    '<b>8. Live.</b> The same code runs on GitHub every weekday at about 8 pm IST and paper-trades two Rs 10 lakh books, with and without the news filter. The record is appended, never edited.',
    '<b>Weak points.</b> Survivorship bias from using today\'s index members; only one parameter set was tested, so the probabilistic Sharpe ratio does not correct for trying many versions; no shorting; closing-price fills ignore the market impact of large orders; the news filter has only a few weeks of history.',
    '<b>Not advice.</b> FinZoid is not registered with SEBI. This is a student research project with paper money. Live positions are shown only after a delay.'));
  root.append(h('div', { class: 'grid' }, p.el));
}
