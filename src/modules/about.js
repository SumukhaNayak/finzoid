// About: the author, the projects behind each module, data sources and method notes.
import { h, panel, read, table, debounce } from '../lib/ui.js';
import { GLOSSARY } from '../lib/glossary.js';

export const meta = { title: 'About', sub: 'Who built FinZoid, what it is built on, and its limits.', tabs: [['about', 'About'], ['new', "What's new"], ['glossary', 'Glossary']] };

export async function render(root, tab, params = {}) {
  if (tab === 'new') return whatsNew(root);
  if (tab === 'glossary') return glossary(root, params);
  const who = panel({ title: 'Made by Sumukha K Nayak', span: 6 });
  who.body.append(read(
    'I am a dual-degree student at <b>BITS Pilani</b> (B.E. Chemical Engineering and M.Sc. Chemistry) with a minor in finance. FinZoid is where I put my finance research into a form that can be explored instead of read.',
    'My interests are <b>market and credit risk</b>, volatility modelling, and corporate finance. Everything here started as a research paper, a model workbook or a case study, and was rebuilt as interactive tools.',
  ));
  const proj = panel({ title: 'Projects behind each module', span: 6 });
  proj.body.append(read(
    '<b>Volatility Lab:</b> a research paper on rough volatility in NIFTY 50 and Bank Nifty. Noise-corrected Hurst estimates, a rough state-space model (Kalman filter on a Markov lift of the fractional kernel) with news and calendar effects, a 14-model forecasting race, rough Heston calibration to NSE options, and VaR/ES and portfolio tests.',
    '<b>Credit Risk India:</b> Merton probability of default for 136 NSE-listed companies, validated on 13 real defaults (2017–2021). A hypothetical loan book with Basel IRB capital, Monte Carlo portfolio loss, stress tests, RBI\'s 2027 expected credit loss rules and wrong-way counterparty risk.',
    '<b>Corporate Finance:</b> a review of Sun Pharma\'s $11.75 billion purchase of Organon (EPS, value, return, leverage and market tests, 20,000-run simulation) and a reverse DCF of Deepak Nitrite asking what return its new polycarbonate plant must earn. The analyzer generalises both into an engine that takes any company.',
    '<b>Market Risk Desk:</b> an extension built for FinZoid on daily NSE index data: VaR and ES backtests, correlation regimes, stress replay and an options lab.',
    '<b>Investments:</b> an extension built for FinZoid: a portfolio optimizer tested out of sample, a bond lab, a market regime monitor and an investor allocation planner. Each tool credits the researchers whose theory it uses; the implementation is mine.',
    '<b>News and Sentiment:</b> an extension built for FinZoid: Indian market headlines from public feeds, scored with FinBERT (Araci 2019) and the Loughran–McDonald (2011) word lists, tagged to companies and themes, with an event study of the price reaction.',
    '<b>Market Today:</b> an extension that runs the projects every evening: a market risk report (filtered historical VaR, volatility regime, breadth), next-day volatility forecasts from EWMA, GARCH, HAR and the rough-volatility predictor of Gatheral, Jaisson and Rosenbaum (2018) with an out-of-sample scoreboard and a live record, IV rank and skew for all F&O underlyings, NSE participant-wise open interest, and a daily Merton early-warning list for the 122 companies of the credit project.',
    '<b>Data Portal:</b> an extension built for FinZoid: NSE bhavcopy and Yahoo Finance data cleaned into ready-to-use prices, returns, annualised statistics, volatility estimates, futures and option chains, free to download for study.',
  ));
  const data = panel({ title: 'Data', span: 6 });
  data.body.append(read(
    'NSE daily index data from 2010 (Yahoo Finance and NSE), 5-minute NIFTY and Bank Nifty data from 2015, and NSE F&O bhavcopies (613 dates, 204,982 out-of-the-money option quotes).',
    'Company prices and balance sheets (Yahoo Finance, screener.in), default dates from rating agency and debenture trustee notices, IBBI recovery data, CRISIL default studies.',
    'Deal and company filings: SEC 8-K, DEFM14A and 10-Q for Organon, Sun Pharma and Deepak Nitrite annual reports and earnings calls.',
    'The loan book is <b>hypothetical</b>: no bank publishes loan-level data, so each company is given a loan of 5% of its borrowings (Rs 25 to 1,500 crore). The companies, prices and defaults are real.',
  ));
  const lim = panel({ title: 'Limits I state openly', span: 6 });
  lim.body.append(read(
    'Volatility: H is quoted as a range (0.1 to 0.2). Forecast gains are significant at one day only. The Transformer denoiser was no better than ridge regression.',
    'Credit: only 13 defaults, and the PD calibration uses the same sample. Most safe firms sit at the Basel PD floor of 3 basis points, so the model separates risky firms better than safe ones.',
    'Corporate finance: both cases depend on forecasts of a single business line. The analyzer presets approximate the original workbooks inside a general model, and each preset says how close it gets.',
    'Nothing on this site is investment advice.',
  ));
  const tech = panel({ title: 'How the site works', span: 12 });
  tech.body.append(read(
    'FinZoid is a static site: plain JavaScript with Plotly for charts, built with Vite. All calculations (variograms, fractional Brownian motion, Merton solver, Monte Carlo loss, VaR backtests, DCF, reverse DCF and simulations) run in the browser. The project outputs are stored as compact JSON files, so the site needs no server and can be hosted free.',
  ));
  const logo = h('div', { class: 'about-logo' },
    h('img', { class: 'brand-logo dark', src: './brand/logo-stacked-dark.svg', alt: 'FinZoid by Sumukha' }),
    h('img', { class: 'brand-logo light', src: './brand/logo-stacked-light.svg', alt: 'FinZoid by Sumukha' }));
  root.append(logo, h('div', { class: 'grid' }, who.el, proj.el, data.el, lim.el, tech.el));
}

const CHANGES = [
  ['27 Dec 2026', 'Portfolio Lab takes quantities: type how many shares or fund units you own (as in your demat or fund statement) and FinZoid works out the weights and the real rupee value from the last prices. Weight entry is still there as the other option, and the Rebalance planner can start from these quantities.'],
  ['27 Dec 2026', 'FinZoid for Python: pip install finzoid (now on PyPI) gives the market data, Portfolio Lab numbers (CAGR, Sharpe, VaR and more for holdings given as quantities) and paper-trading accounts with the website\'s rules. Guide and examples on Data Portal → API.'],
  ['25 Dec 2026', 'Install FinZoid as an app: on Android, a bar offers Install and the sidebar has an Install app button. It adds FinZoid to the home screen with its icon, opens full screen and updates by itself, with no APK warnings. On other phones and computers the button shows the steps.'],
  ['25 Dec 2026', 'New FinZoid logo: the F and Z with a rising arrow, now in the sidebar, the browser tab, the app icon and start screen (app 2.0), the share image and the title page and page headers of both portfolio reports.'],
  ['25 Dec 2026', 'FinZoid score: Portfolio Lab → Score rates a portfolio out of 10 for the long term (return against the NIFTY 50, Sharpe, Sortino, worst fall, downside beta, down capture, diversification, consistency, liquidity) and the short term (the stock-ranking model, sell signals, momentum, the one-year outlook, current volatility, the VaR backtest, news sentiment, market conditions, credit warnings), with every part and its scale shown. The score is also at the end of both reports.'],
  ['25 Dec 2026', 'Downside analysis: Portfolio Lab → Downside shows downside and upside beta, the semi-variance beta, downside correlation, daily capture, tail beta, tail dependence, semi-deviation, expected shortfall, worst stretches and time under water, for the portfolio and each holding, with a rolling downside beta chart. Added to both reports.'],
  ['25 Dec 2026', 'Signal backtest: Portfolio Lab → Signal backtest replays the last N trading days (you choose N) on your holdings under three plans: hold everything, the automated trading system (machine-learning rank, news sentiment, trend, volatility, market regime and a stop-loss) and technical rules. It shows net profit or loss after charges, by holding, with every trade.'],
  ['25 Dec 2026', 'Plain-language report: a second report written for readers without a finance background, next to the full report. Both download as PDF or LaTeX.'],
  ['25 Dec 2026', 'Options Greeks: Market Risk Desk → Options & Greeks now shows 15 Greeks (delta, gamma, vega, theta, rho, epsilon, vanna, volga, charm, veta, speed, zomma, color, ultima, dual delta) for each leg and the position, Greek profiles across price, time and volatility, P&L and Greek heatmaps, and a Taylor-series P&L split. The Stock Desk options builder adds the second-order Greeks and a Greek profile chart.'],
  ['25 Dec 2026', 'Every NIFTY 500 company and 13 popular ETFs (NIFTYBEES, BANKBEES, JUNIORBEES, SILVERBEES, MON100 and others) are now in Portfolio Lab, Paper Trading, Technical Lab, the Stock Desk, the screener and the Data Portal, with daily history from 2015 or their listing.'],
  ['25 Dec 2026', 'Liquidity: a new Stock Desk tab ranks every stock and ETF on Amihud illiquidity, Amivest, Roll, Corwin-Schultz and Abdi-Ranaldo spreads, zero-return days, Kyle lambda, Pastor-Stambaugh gamma and turnover, with a liquidity grade. Portfolio Lab has a Liquidity tab (days to sell, exit cost, liquidation schedule, liquidity-adjusted VaR), and the PDF report has a Liquidity section.'],
  ['25 Dec 2026', 'Portfolio Lab report: download a typeset PDF report of your portfolio (summary, scorecard, holdings, performance, every metric, VaR, stress tests, scenarios, volatility, one-year outlook, Algo model view, signals, other mixes, alerts, decision list, method and definitions), or its LaTeX source to edit in Overleaf. Built on your device; nothing is uploaded.'],
  ['25 Dec 2026', 'Portfolio Lab Outlook and Decisions tabs: the Algo Trader model\'s rank for each NIFTY 100 holding (5 trading days late) with its out-of-sample record, a one-year outlook with a GARCH volatility forecast, market scenarios (NIFTY, banks, IT, gold, the rupee), the sector mix, a scorecard and one decision list from every check. Performance now lists 69 metrics, monthly returns and the worst drawdowns.'],
  ['25 Dec 2026', 'Delayed prices now refresh every 10 minutes in Indian market hours and every 15 minutes in US hours.'],
  ['25 Dec 2026', 'Technical alerts on My FinZoid: get a note when a stock\'s RSI reaches a level, or when it closes above or below its N-day average.'],
  ['25 Dec 2026', 'Stock Desk Compare: up to four stocks side by side, with growth of 100, falls from the previous high, returns, risk, ratios and the correlation of daily returns.'],
  ['25 Dec 2026', 'Stock Desk Screener: filter the NIFTY 100 on P/E, P/B, ROE, debt, dividend yield, profit growth, returns, RSI, trend and momentum, with seven ready-made screens and a CSV download. Results calendar: the next 60 days of results dates with the options market\'s implied move, and recent dividends.'],
  ['25 Dec 2026', 'Stock Desk (key Q): a quote page for every stock (price, company ratios, peers, technical picture, options, credit watch, news and seasonality), a NIFTY 100 heatmap with delayed prices, sector rotation against NIFTY 50 with a test of what it predicts, a seasonality heatmap, and an options strategy builder on real NSE option prices with Greeks, breakevens and risk-neutral odds.'],
  ['25 Dec 2026', 'Fixed: NIFTY Midcap 100, Smallcap 100 and Media had stopped updating in May 2026. They are now filled from NSE\'s daily index-close files.'],
  ['25 Dec 2026', 'Technical Lab (key C): candlestick charts with 14 indicators read in plain words, a daily NIFTY 100 scanner with market breadth, a strategy tester for 8 rules with stops, a parameter grid and a test on all NIFTY 100 stocks, and a guide to the research.'],
  ['25 Dec 2026', 'Portfolio Lab Signals: each holding checked against trend, swing or risk rules, with your buy price, market regime, news and credit flags, a tax note and each rule\'s five-year record on that holding.'],
  ['25 Dec 2026', 'Delayed intraday prices (up to about 15 minutes old) in the market tape, Paper Trading, charts, Signals and the Algo Trader books during market hours.'],
  ['25 Dec 2026', 'Loans and EMI calculator (Investments): EMI, total interest, the effect of extra payments and of a repo-linked rate change, and a downloadable schedule. Portfolio Lab SIP backtest takes a yearly step-up.'],
  ['25 Dec 2026', 'Portfolio Lab rebalance planner: the exact shares to buy or sell, with charges, to move fresh money, your My FinZoid portfolio or your paper account to your target weights.'],
  ['25 Dec 2026', 'Portfolio Lab accepts 46 US stocks and ETFs, priced in rupees with the daily USD/INR rate, to test global diversification. Paper-trading holdings in both markets can be sent to Portfolio Lab.'],
  ['25 Dec 2026', 'Market Today shows a US overnight panel: S&P 500, Nasdaq, Dow, small caps, gold and bonds, plus the biggest moves among 40 US large caps.'],
  ['25 Dec 2026', 'Price alerts on My FinZoid for Indian and US symbols (above, below, or a daily move), shown when FinZoid opens after a new close. Search finds US stocks and opens the trade ticket.'],
  ['25 Dec 2026', 'Portfolio Lab SIP backtest: what a monthly SIP in your mix would be worth today, its XIRR, and the same SIP in NIFTY 50 or as a lump sum.'],
  ['25 Dec 2026', 'Paper Trading estimates Indian capital gains tax on your trades (20% short-term, 12.5% long-term above Rs 1.25 lakh, 4% cess). 17 new glossary terms; the Overview links the new sections.'],
  ['25 Dec 2026', 'Paper Trading: trade 101 Indian (NIFTY 100 and gold) and 46 US stocks and ETFs with virtual money (Rs 10 lakh and $10,000) at real closing prices with real charges. Market, limit and stop-loss orders fill only at a close published after the order, so results cannot be gamed.'],
  ['25 Dec 2026', 'Algo Trader: a machine-learning stock selection system for the NIFTY 100 with risk management, a walk-forward backtest since 2018 against momentum and NIFTY, and two live paper-trading books (with and without a news-sentiment filter) updated every evening.'],
  ['25 Dec 2026', 'Portfolio Lab: build your own mix of stocks, indices, gold and mutual funds, then run performance, four VaR methods with a backtest, risk contributions, crisis replays, volatility forecasts, an optimiser, a goal planner and a holdings check on it. Share it with a link.'],
  ['25 Dec 2026', 'Market Today: an evening risk report, next-day volatility forecasts with a public track record, IV rank and skew for every F&O stock, FII and DII positions, and a daily credit early-warning list.'],
  ['25 Dec 2026', 'Data Portal: mutual funds (30 schemes, rolling returns), beta and alpha regressions, and an API page with Python, R and Excel code.'],
  ['25 Dec 2026', 'Optional sign-in with an email link syncs the watchlist and portfolio across devices. Daily risk report on Telegram (t.me/FinZoidDaily).'],
  ['25 Dec 2026', 'My FinZoid: a portfolio tracker with profit and loss, VaR and beta. News: a page to test FinBERT against your own labels. Glossary and faster charts on phones.'],
  ['24 Dec 2026', 'Search (Ctrl+K), My FinZoid watchlist, disclaimer and privacy page, share links and a notice when new data arrives.'],
  ['24 Dec 2026', 'The site now refreshes itself: news every 3 hours, prices, futures, options and the full market every weekday evening.'],
  ['23 Dec 2026', 'News and Sentiment with FinBERT and an event study; the Data Portal with prices, returns, volatility models, futures and option chains.'],
  ['22 Dec 2026', 'First version: Volatility Lab, Credit Risk India, Market Risk Desk, Corporate Finance and Investments. Android app.'],
];

function whatsNew(root) {
  const p = panel({ title: "What's new", span: 12, flush: true });
  p.body.append(table({ columns: [{ key: 'd', label: 'Date' }, { key: 't', label: 'Change' }], rows: CHANGES.map(([d, t]) => ({ d, t })), maxHeight: 0 }));
  root.append(h('div', { class: 'grid' }, p.el));
}

function glossary(root, params) {
  const q = h('input', { type: 'search', placeholder: 'Find a term, e.g. skew', 'aria-label': 'Find a term', value: params.q || '' });
  const p = panel({ title: `Glossary · ${GLOSSARY.length} terms`, span: 12, flush: true });
  const rows = GLOSSARY.map(([t, a, d]) => ({ t, a, d }));
  const tb = table({ columns: [{ key: 't', label: 'Term' }, { key: 'a', label: 'Area' }, { key: 'd', label: 'Meaning' }], rows, maxHeight: 0, initialSort: ['t', 1] });
  const f = () => { const s = q.value.trim().toLowerCase(); tb.update(rows.filter((r) => !s || (r.t + ' ' + r.a + ' ' + r.d).toLowerCase().includes(s))); };
  q.addEventListener('input', debounce(f, 80));
  p.body.append(h('div', { class: 'wl-bar' }, q), tb);
  root.append(h('div', { class: 'grid' }, p.el));
  f();
}
