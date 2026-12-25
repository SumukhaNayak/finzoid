// Landing page: what FinZoid is, headline numbers, and a way into each module.
import { installButton } from '../lib/install.js';
import { h, kpis, badge } from '../lib/ui.js';
import { draw, colors, line, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';

export const meta = { title: 'Overview', sub: 'Four research projects turned into one interactive terminal.', tabs: [['home', 'Overview']] };

const FINDINGS = [
  ['0.12', 'Hurst exponent of NIFTY volatility after removing range noise', 'Naive estimate 0.057. Options say 0.128. Volatility is rough, but less rough than it first looks.'],
  ['+7.0%', 'One-day forecast gain of M7 over HAR-X, NIFTY 50', 'Diebold–Mariano p = 0.003. Bank Nifty +5.2% (p = 0.001).'],
  ['1.9 vs 4–9 d', 'Half-life of overnight vs own-session news', 'Volatility forgets the gap in about two days and remembers its own shocks for a week.'],
  ['0.89', 'AUC of the Merton default model among indebted companies', '136 NSE companies, 13 real defaults 2017–2021, median warning 13 months.'],
  ['Rs 2,050 cr', '99.9% one-year loss on a Rs 23,572 cr loan book', 'Against Rs 59 cr expected loss and Rs 723 cr Basel IRB capital.'],
  ['1.3x', 'Rise in provisions under RBI\'s 2027 ECL rules', 'Rs 79 cr under the old 0.40% rule to Rs 103 cr. Loan by loan: Rs 134 cr.'],
  ['56%', 'Share of 20,000 simulations where Organon is worth less than Sun paid', 'EPS rises 4.6% in FY28 and 32% by FY30, yet value is about zero.'],
  ['28.3%', 'Return Deepak Nitrite\'s new plant must earn to justify the share price', 'That needs a 46% margin. The old business never beat 24.7%.'],
];

const MODS = [
  { id: 'vol', code: 'VOL', title: 'Volatility Lab', text: 'Measurement noise and the Hurst exponent, a rough-path simulator, news memory, the forecasting race, the NSE option surface and a vol-targeting backtest.', tags: ['Rough volatility', 'Kalman filter', 'Implied vol'] },
  { id: 'credit', code: 'CRDT', title: 'Credit Risk India', text: 'Merton distance to default for 122 loans, firm monitor with real defaults, Vasicek loss simulator, stress tests, RBI ECL staging and wrong-way counterparty risk.', tags: ['PD / LGD / EAD', 'Basel IRB', 'CVA'] },
  { id: 'risk', code: 'MRSK', title: 'Market Risk Desk', text: 'VaR and ES backtests with Kupiec and Christoffersen tests on 18 NSE, gold and global series, correlation regimes, historical stress replay and an options Greeks lab.', tags: ['VaR / ES', 'Backtesting', 'Greeks'] },
  { id: 'corp', code: 'CORP', title: 'Corporate Finance', text: 'Any company: DCF and reverse DCF, sensitivity grids, Monte Carlo, DDM / residual income / EVA / APV, an M&A lab, capex appraisal and real options.', tags: ['DCF', 'Reverse DCF', 'M&A'] },
  { id: 'invest', code: 'INVS', title: 'Investments', text: 'Portfolio optimizer with out-of-sample tests and Black–Litterman, a bond lab (duration, convexity, Nelson–Siegel, immunisation), a market regime monitor and an investor planner.', tags: ['Markowitz', 'Bonds', 'Allocation'] },
];
const MODS3 = [
  { id: 'plab', code: 'PLAB', title: 'Portfolio Lab', text: 'Build your own mix of stocks, indices, gold and mutual funds, then run four VaR methods with a backtest, crisis replays, volatility forecasts, an optimiser and a goal planner on it.', tags: ['VaR', 'Stress tests', 'Optimiser'] },
  { id: 'algo', code: 'ALGO', title: 'Algo Trader', text: 'A machine-learning stock picker for the NIFTY 100 with risk management, tested walk-forward since 2018 and paper-traded live every evening, with and without a news filter.', tags: ['Gradient boosting', 'Walk-forward', 'FinBERT'] },
  { id: 'paper', code: 'PAPER', title: 'Paper Trading', text: 'Trade Indian and US stocks with virtual money at real prices with real charges, including delayed intraday prices. Orders fill only at a price published after you place them.', tags: ['India', 'US', 'Real charges'] },
  { id: 'tech', code: 'TECH', title: 'Technical Lab', text: 'Candlestick charts with 14 indicators explained in plain words, a daily NIFTY 100 scanner with market breadth, and a strategy tester that shows whether a rule beats buy-and-hold after charges, on one stock and on all 100.', tags: ['RSI · MACD', 'Scanner', 'Backtests'] },
  { id: 'stock', code: 'DESK', title: 'Stock Desk', text: 'A quote page for every stock with ratios, peers, news, credit and options data; a NIFTY 100 heatmap; sector rotation with a test of whether it predicts anything; seasonality; and an options strategy builder on real NSE prices.', tags: ['Heatmap', 'Rotation', 'Options builder'] },
  { id: 'plab/signals', code: 'SIGNAL', title: 'Portfolio signals', text: 'Your holdings checked against trend, swing or risk rules: Add, Hold, Watch, Trim or Exit, with the reason, your buy price, the market regime, news and credit flags, a tax note and each rule\'s past record.', tags: ['Your buy price', 'Rules', 'Regime'] },
];
const MODS2 = [
  { id: 'today', code: 'TODAY', title: 'Market Today', text: 'An evening risk report written from live NSE data, next-day volatility forecasts with a public track record, IV rank and skew for every F&O stock, FII and DII positions, and a daily credit early-warning list.', tags: ['VaR', 'Rough vol', 'Credit watch'] },
  { id: 'news', code: 'NEWS', title: 'News and Sentiment', text: 'Live Indian market headlines scored by FinBERT, a finance language model, with the stock\'s abnormal return after each story, a daily tone index and an event study of whether news moves prices.', tags: ['NLP', 'FinBERT', 'Event study'] },
  { id: 'data', code: 'DATA', title: 'Data Portal', text: 'Clean, ready-to-download NSE data: prices and returns in any frequency, annualised statistics, seven volatility models, futures, full option chains with implied vol, and the whole market each day.', tags: ['CSV / JSON', 'Bhavcopy', 'Volatility'] },
];

export async function render(root) {
  const C = colors();
  const hero = h('section', { class: 'hero' },
    h('div', {},
      h('div', { class: 'who' }, 'FinZoid · by ', h('b', {}, 'Sumukha K Nayak')),
      h('h2', { html: 'Research-grade finance tools on <em>real Indian market data</em>' }),
      h('p', {}, 'FinZoid brings together my research on rough volatility, a credit risk model of Indian companies, and two corporate finance case studies (Sun Pharma–Organon and Deepak Nitrite). Each project is rebuilt here as an interactive tool. Every model runs in your browser, so you can change an assumption and see the result at once.')),
    h('div', { class: 'read' },
      h('p', {}, h('b', {}, 'How to read the labels')),
      h('div', { class: 'stack', style: { gap: '6px' } },
        h('div', {}, badge('real'), ' numbers taken directly from my project outputs'),
        h('div', {}, badge('live'), ' recomputed in your browser from real market or project data'),
        h('div', {}, badge('sim'), ' synthetic paths or illustrative inputs'),
        h('div', {}, badge('ext'), ' new features built on top of the original projects'))));

  const strip = kpis([
    { l: 'Hurst exponent, NIFTY', v: '0.117', tone: 'acc', d: 'noise-corrected' },
    { l: 'M7 gain vs HAR-X', v: '+7.05%', tone: 'pos', d: '1 day, p = 0.003' },
    { l: 'Default model AUC', v: '0.89', d: 'indebted firms' },
    { l: 'Loan book 99.9% loss', v: 'Rs 2,050 cr', d: 'EL Rs 59 cr' },
    { l: 'Organon value < price', v: '56%', tone: 'neg', d: 'of 20,000 runs' },
    { l: 'Deepak plant return needed', v: '28.3%', tone: 'neg', d: 'vs 15% base' },
  ]);

  const cards = MODS.map((m) => {
    const spark = h('div', { class: 'spark' });
    const a = h('a', { class: 'mod-card', href: `#/${m.id}` },
      h('div', { class: 'top' }, h('span', {}, m.code)),
      h('h4', {}, m.title), h('div', { class: 'tags' }, m.tags.join(' · ')), spark, h('p', {}, m.text), h('div', { class: 'go' }, 'Open module →'));
    a._spark = spark; a._id = m.id;
    return a;
  });
  const cards2 = MODS2.map((m) => {
    const spark = h('div', { class: 'spark' });
    const a = h('a', { class: 'mod-card', href: `#/${m.id}` },
      h('div', { class: 'top' }, h('span', {}, m.code), h('span', { class: 'new' }, 'NEW')),
      h('h4', {}, m.title), h('div', { class: 'tags' }, m.tags.join(' · ')), spark, h('p', {}, m.text), h('div', { class: 'go' }, 'Open module →'));
    a._spark = spark;
    return a;
  });

  const find = h('section', { class: 'panel s8' },
    h('div', { class: 'panel-h' }, h('h3', {}, 'Key findings'), h('div', { class: 'actions' }), badge('real')),
    h('div', { class: 'panel-b' }, ...FINDINGS.map(([big, t, s]) => h('div', { class: 'finding' }, h('div', { class: 'big' }, big), h('div', { class: 't' }, t, h('span', {}, s))))));
  const how = h('section', { class: 'panel s4' },
    h('div', { class: 'panel-h' }, h('h3', {}, 'What makes it different')),
    h('div', { class: 'panel-b' }, h('div', { class: 'read' },
      h('p', { html: '<b>Real data, honest results.</b> NSE prices from 2010, 205,000 option quotes, balance sheets of 136 companies, 13 dated defaults, SEC and NSE filings. Negative results are shown too.' }),
      h('p', { html: '<b>Built to be questioned.</b> Every chart has a control. Change the noise variance, the default correlation, the plant return or the synergies and the conclusion updates.' }),
      h('p', { html: '<b>Beyond the papers.</b> New tools extend each project: a VaR backtester, a general reverse-DCF engine, an M&A lab, real options, a portfolio optimizer and a bond lab. Each tool names the authors of the theory it uses.' }),
      h('p', { html: '<b>Keyboard:</b> Ctrl+K or / to search, 1 to 9 and 0 to switch modules, ? for all shortcuts.' }))));

  const cards3 = MODS3.map((m) => h('a', { class: 'mod-card', href: `#/${m.id}` },
    h('div', { class: 'top' }, h('span', {}, m.code), h('span', { class: 'new' }, 'NEW')),
    h('h4', {}, m.title), h('div', { class: 'tags' }, m.tags.join(' · ')), h('p', {}, m.text), h('div', { class: 'go' }, 'Open →')));
  const JOBS = [
    ['Check the risk of my portfolio', 'Add your stocks and funds, see VaR, crisis replays and beta.', '#/plab/build'],
    ['Practise trading', 'Rs 10 lakh or $10,000 of virtual money at real prices.', '#/paper/trade'],
    ['Plan a SIP or a goal', 'What a monthly SIP would have made, and the chance of reaching a target.', '#/plab/sip'],
    ['Check my holdings against rules', 'Trend, swing or risk rules on each holding, with the reasons.', '#/plab/signals'],
    ['Read a chart', 'Candles, RSI, MACD and more, each explained in plain words.', '#/tech/chart'],
  ];
  const start = h('div', { class: 'jobs' }, h('div', { class: 'faint' }, 'Start here'), h('div', { class: 'jobs-g' }, ...JOBS.map(([t, d, href]) => h('a', { class: 'job', href }, h('b', {}, t), h('span', {}, d)))));
  const inst = installButton('install-link', 'Install FinZoid');
  const instLine = h('div', { class: 'install-line faint' }, 'Use FinZoid like an app on your phone or computer, with its own icon: ', inst);
  if (inst.style.display === 'none') instLine.style.display = 'none';
  root.append(h('div', { class: 'stack' }, hero, strip, start, instLine, h('div', { class: 'cards2' }, ...cards3), h('div', { class: 'cards5' }, ...cards), h('div', { class: 'cards2' }, ...cards2), h('div', { class: 'grid' }, find, how)));

  // Sparklines from real data
  const sparkLayout = { margin: { l: 0, r: 0, t: 0, b: 0 }, xaxis: { visible: false }, yaxis: { visible: false }, showlegend: false, hovermode: false };
  const cfg = { displayModeBar: false, staticPlot: true };
  load('vol_series').then((d) => {
    const s = d.NIFTY50, n = s.h.length, x = [], y = [];
    for (let i = Math.max(0, n - 1500); i < n; i += 3) { const r = Math.log(s.h[i] / s.l[i]); if (r > 0) { x.push(s.date[i]); y.push((r / Math.sqrt(4 * Math.log(2))) * Math.sqrt(252) * 100); } }
    draw(cards[0]._spark, [line(x, y, '', C.accent, { line: { width: 1, color: C.accent } })], sparkLayout, cfg);
  });
  load('credit_book').then((d) => {
    const L = d.tables.loss_distribution_current;
    draw(cards[1]._spark, [{ type: 'bar', x: L.loss_from.slice(1, 60), y: L.simulations.slice(1, 60), marker: { color: withAlpha(C.c[0], 0.8) } }], { ...sparkLayout, bargap: 0.1, yaxis: { visible: false, type: 'log' } }, cfg);
  });
  load('market').then((d) => {
    const v = d.series['NIFTY 50'];
    draw(cards[2]._spark, [line(d.date, v, '', C.c[2], { line: { width: 1, color: C.c[2] }, fill: 'tozeroy', fillcolor: withAlpha(C.c[2], 0.08) })], { ...sparkLayout, yaxis: { visible: false, range: [Math.min(...v) * 0.9, Math.max(...v) * 1.02] } }, cfg);
  });
  load('corp').then((d) => {
    draw(cards[3]._spark, [{ type: 'histogram', x: d.dn_sim, nbinsx: 40, marker: { color: withAlpha(C.c[4], 0.8) } }], { ...sparkLayout, bargap: 0.08 }, cfg);
  });
  load('market').then((d) => {
    const g = d.series['GOLD (GOLDBEES)'], n = d.series['NIFTY 50'], x = [], a = [], b = [];
    let g0 = null, n0 = null;
    d.date.forEach((dt, i) => { if (g[i] == null || n[i] == null) return; if (g0 == null) { g0 = g[i]; n0 = n[i]; } x.push(dt); a.push(g[i] / g0); b.push(n[i] / n0); });
    draw(cards[4]._spark, [line(x, a, '', C.c[3], { line: { width: 1, color: C.c[3] } }), line(x, b, '', C.c[0], { line: { width: 1, color: C.c[0] } })], sparkLayout, cfg);
  });
  load('insights/volfc').then((d) => {
    const X = d.idx.NIFTY50;
    draw(cards2[0]._spark, [line(X.d, X.rough, '', C.accent, { line: { width: 1, color: C.accent } }), line(X.d, X.act, '', C.faint, { line: { width: 0.8, color: C.faint } })], { ...sparkLayout, yaxis: { visible: false } }, cfg);
  }).catch(() => {});
  load('news').then((d) => {
    const D = d.daily.filter((r) => r[2] >= 3);
    draw(cards2[1]._spark, [{ type: 'bar', x: D.map((r) => r[0]), y: D.map((r) => r[1]), marker: { color: D.map((r) => (r[1] >= 0 ? withAlpha(C.pos, 0.8) : withAlpha(C.neg, 0.8))) } }], { ...sparkLayout, bargap: 0.2 }, cfg);
  }).catch(() => {});
  load('portal/fo/idx_stats').then((d) => {
    const R = d.filter((r) => r[1] === 'NIFTY' && r[5] != null);
    draw(cards2[2]._spark, [line(R.map((r) => r[0]), R.map((r) => r[5]), '', C.accent, { line: { width: 1, color: C.accent }, fill: 'tozeroy', fillcolor: withAlpha(C.accent, 0.08) })], { ...sparkLayout, yaxis: { visible: false, range: [5, 32] } }, cfg);
  }).catch(() => {});
}
