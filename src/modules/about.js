// About: what FinZoid is, the author, what each section is built on, data sources and limits.
import { h, panel, read, table, debounce } from '../lib/ui.js';
import { GLOSSARY } from '../lib/glossary.js';

export const meta = { title: 'About', sub: 'What FinZoid is, who made it, what it is built on, and its limits.', tabs: [['about', 'About'], ['new', "What's new"], ['glossary', 'Glossary']] };

export async function render(root, tab, params = {}) {
  if (tab === 'new') return whatsNew(root);
  if (tab === 'glossary') return glossary(root, params);
  const what = panel({ title: 'What FinZoid is', span: 6 });
  what.body.append(read(
    'FinZoid is a free website and Android app for following the Indian market, checking a portfolio and practising trading with virtual money. It also keeps, in full, the finance research it grew out of.',
    'There are no accounts, fees or adverts. Market data is refreshed by scheduled jobs, every calculation runs on your own device, and your watchlist, holdings and paper accounts stay in your browser unless you choose to sign in and sync them.',
  ));
  const who = panel({ title: 'Made by Sumukha K Nayak', span: 6 });
  who.body.append(read(
    'I am a dual-degree engineering student at <b>BITS Pilani</b> who works on fintech, with a minor in finance. My work is on <b>market and credit risk</b>, volatility modelling and corporate finance.',
    'FinZoid started as four of my research projects, rebuilt as tools that anyone can change and check. The everyday sections (portfolio, paper trading, stocks, charts, options, news) were added on top of them. Every tool names the authors of the theory it uses; the code is mine.',
  ));
  const proj = panel({ title: 'What each section is built on', span: 12 });
  proj.body.append(read(
    '<b>Market Today:</b> an evening report run on fresh NSE data: filtered historical VaR, the volatility regime, breadth, next-day volatility forecasts (EWMA, GARCH, HAR and the rough-volatility predictor of Gatheral, Jaisson and Rosenbaum, 2018) with a public record, NSE participant-wise open interest, and a daily Merton early-warning list.',
    '<b>Stocks, Charts and Options:</b> quotes, ratios, peers and a screener for the NIFTY 500 and 13 ETFs; candlestick charts with 14 indicators and a rule tester that counts charges; an options strategy builder on NSE option chains, IV rank and skew for every F&O underlying, and 15 Black–Scholes–Merton Greeks checked against finite differences.',
    '<b>News:</b> headlines from public feeds scored with FinBERT (Araci, 2019) and the Loughran–McDonald (2011) word lists, tagged to companies and themes, with an event study of the price reaction.',
    '<b>Portfolio:</b> your holdings valued at the last close, 69 performance measures, four VaR methods with a Kupiec backtest, crisis replays, liquidity measures (Amihud, Roll, Corwin–Schultz and others), rule-based signals with their past record, an optimiser, SIP and goal planners, and a PDF report.',
    '<b>Paper Trading and Algo Trader:</b> virtual accounts for NSE and US stocks that fill only at prices published after the order, with Indian and US charges; and a gradient-boosting model for NIFTY 100 stocks with news sentiment and risk rules, tested walk-forward and paper-traded every evening.',
    '<b>Volatility:</b> research on rough volatility in NIFTY 50 and Bank Nifty: noise-corrected Hurst estimates, a rough state-space model (a Kalman filter on a Markov lift of the fractional kernel) with news and calendar effects, a 14-model forecasting race and rough Heston calibration to NSE options.',
    '<b>Credit risk:</b> Merton probability of default for 136 NSE-listed companies, checked on 13 real defaults (2017–2021); a hypothetical loan book with Basel IRB capital, Monte Carlo portfolio loss, stress tests, RBI\'s 2027 expected credit loss rules and wrong-way counterparty risk.',
    '<b>Valuation:</b> a review of Sun Pharma\'s $11.75 billion purchase of Organon (EPS, value, return, leverage and market tests, 20,000-run simulation) and a reverse DCF of Deepak Nitrite asking what return its new polycarbonate plant must earn, generalised into an engine for any company.',
    '<b>Market risk, Asset allocation and Calculators:</b> VaR and ES backtests on 18 series, correlation regimes and stress replays; optimisers tested out of sample, Black–Litterman and a regime monitor; an investor profile, a loan EMI planner and a bond calculator.',
    '<b>Data and API:</b> NSE bhavcopy and Yahoo Finance data cleaned into prices, returns, statistics, volatility estimates, futures and option chains, free to download, with a Python library (pip install finzoid).',
  ));
  const data = panel({ title: 'Data', span: 6 });
  data.body.append(read(
    'Prices: NSE and Yahoo Finance daily data from 2015 for 520 stocks, ETFs and indices, 46 US stocks and ETFs, and 30 mutual funds (AMFI NAVs). Delayed prices during market hours from Yahoo Finance, up to about 15 minutes late.',
    'Derivatives: NSE F&O bhavcopies and option chains. Research data: 5-minute NIFTY and Bank Nifty data from 2015 and 204,982 out-of-the-money option quotes.',
    'Companies: prices and balance sheets (Yahoo Finance, screener.in), default dates from rating agency and debenture trustee notices, IBBI recovery data, CRISIL default studies, and SEC and company filings for the two valuation cases.',
    'The loan book in Credit risk is <b>hypothetical</b>: no bank publishes loan-level data, so each company is given a loan of 5% of its borrowings (Rs 25 to 1,500 crore). The companies, prices and defaults are real.',
  ));
  const lim = panel({ title: 'Known limits', span: 6 });
  lim.body.append(read(
    'Prices are delayed or end-of-day, never real-time exchange prices. Company ratios come from Yahoo Finance and can lag the latest results.',
    'Algo Trader uses today\'s NIFTY 100 members for its whole history (survivorship bias), and its edge after charges is small. High-low spread estimators overstate the spreads of very liquid stocks.',
    'Volatility: H is quoted as a range (0.1 to 0.2), and forecast gains are significant at one day only. Credit: only 13 defaults, and the PD calibration uses the same sample. Valuation: both cases depend on forecasts of a single business line.',
    'Nothing on FinZoid is investment advice. FinZoid is not registered with SEBI.',
  ));
  const tech = panel({ title: 'How it runs', span: 12 });
  tech.body.append(read(
    'FinZoid is a static site (plain JavaScript, Plotly charts, built with Vite) hosted free on GitHub Pages; the Android app carries the same pages. Scheduled jobs refresh the data: news every 3 hours, delayed prices every 10 minutes in market hours, and everything else at 8 pm IST on weekdays. All calculations, from VaR backtests and the Merton solver to DCFs and simulations, run in your browser, so no server sees your data.',
  ));
  const logo = h('div', { class: 'about-logo' },
    h('img', { class: 'brand-logo dark', src: './brand/logo-stacked-dark.svg', alt: 'FinZoid by Sumukha' }),
    h('img', { class: 'brand-logo light', src: './brand/logo-stacked-light.svg', alt: 'FinZoid by Sumukha' }));
  root.append(logo, h('div', { class: 'grid' }, what.el, who.el, proj.el, data.el, lim.el, tech.el));
}

const CHANGES = [
  ['3 Jan 2027', 'Options → Open interest: open interest and its change by strike for every NSE index and stock option, put-call ratio, max pain, the expected move from the at-the-money straddle, the volatility smile, and a table of the biggest changes read through implied volatility, so the daily fall in premiums near expiry does not mislead. It also tests max pain on a year of NIFTY and Bank Nifty expiries: it was nearer the expiry close than the day\'s own close on fewer than half of days.'],
  ['3 Jan 2027', 'Stocks → Screener: write a screen as a query, such as pe < 20 AND roe > 15 AND de < 0.5, with brackets, OR, NOT, text fields and arithmetic between fields (pe < growth). About 40 fields, eight examples, saved screens and error messages that point at the problem. Extra fields in a query become extra columns.'],
  ['3 Jan 2027', 'New Tax page (My money → Tax). Old or new regime for FY 2026-27 with your gains on shares, HRA, deductions, rebate, surcharge and marginal relief, and the deductions at which the old regime would win. Capital gains from your broker\'s tradebook: first in, first out matching, grandfathering at the 31 January 2018 high, intraday trades kept apart, losses set off as the law requires, the 2024 rate change, and long-term sales in the ITR layout. Tax harvesting: which losses would lower this year\'s tax, how much tax-free long-term gain is left, and when each holding turns long-term. Your tradebook stays in your browser.'],
  ['3 Jan 2027', 'Algo Trader → Strategy lab: 14 trading strategies from published research (trend filter, moving-average crossover, Donchian breakout, dual momentum with gold, volatility targeting, turn of the month, 12-1 momentum, 52-week high, low volatility, momentum with low volatility, short-term reversal, RSI(2) pullbacks, Bollinger band reversion and pairs trading), each with its own settings, Indian trading costs, an out-of-sample split, optional trend and volatility risk filters, holdings shown with a 5-day delay, and a "Test every setting" check with a walk-forward result. Compare strategies ranks all of them, allows for luck with the deflated Sharpe ratio, shows how alike they are, and combines any of them into one blend. Every test runs in your browser.'],
  ['3 Jan 2027', 'Phones: pages with tabs no longer move sideways by a few pixels.'],
  ['3 Jan 2027', 'Help understands meaning: a small sentence-matching model that runs in your browser compares your question with the questions FinZoid can answer, so different wordings reach the right tool. It remembers the last stock and topic, so "and Infosys?", "is it liquid?" and "and 20 years?" work as follow-ups. Nothing you type leaves your device; the matching files (about 34 MB) download once, the first time Help is opened. Also fixed: single everyday words such as "data" or "capital" no longer pick a company, and short names such as SBI, HUL, L&T and Airtel are recognised.'],
  ['3 Jan 2027', 'Help: the button in the corner answers questions about a stock ("How is TCS doing?"), a term ("What is VaR?") or a task ("SIP for 10 years"), from FinZoid\'s own guides, glossary and prices, and opens the right tool. "Walk me through" on every page points at each step on the page. Also fixed: option buttons that wrapped into a box, stretched input boxes, tables cut off on the right, years shown as 2,023, confusing log-scale labels, zero shown in green or red, rising emissions shown in green, and tool buttons covering charts on phones.'],
  ['3 Jan 2027', 'A new look for the whole site. The menus at the top are grouped into Markets, My money, Research, and Learn and data, and each item says which question it answers. Every tool opens with "How to use this page": its question, three steps ("Show me" points at the part of the page meant) and what the numbers mean. Words with a dotted underline show a short definition when you tap them, and the ? next to a figure explains it. Search also finds tools by what you want to do (for example EMI or SIP). The home page starts with common questions, All tools lists every tool with what you give it and what you get back, a short tour shows new visitors around, and the theme follows your device until you pick one. New fonts: Plus Jakarta Sans for headings and Inter for text and numbers.'],
  ['2 Jan 2027', 'Climate, a new page under Research and models: the Scope 1, 2 and 3 emissions of every NIFTY 500 company from its own SEBI BRSR filing, its emissions per rupee of revenue against its sector, and the change since last year. The carbon price test shows what a price per tonne of CO2 would cost each company as a share of its revenue and profit. Portfolio has a new Climate tab with the weighted carbon intensity of your holdings and your share of their emissions, and each stock\'s Quote page shows its emissions.'],
  ['31 Dec 2026', 'Stocks → Analysis → Your position and report: enter the shares you hold and your average price (and margin funding, if used) to see the result if sold now after all charges and interest, the breakeven price, the chance of reaching it within 1 to 60 trading days from the stock\'s own past and from option volatility, where trend, volume, delivery, futures, news and the market point, and how that reading has done on the stock\'s history. Download it all as a typeset PDF report, with or without a position.'],
  ['28 Dec 2026', 'Stocks → Analysis: everything to check before a trade of a few days. Every dividend since 2015 with how far the price fell on the ex-date and how many days it took to recover, delivery % (shares taken into demat) against its average, buying and selling pressure from volume and today\'s 5-minute bars, futures build-up for F&O stocks, bulk and block deals, news tone, price levels, and a planner that shows how often a profit target (say Rs 2,000 in 4 days) was reached in the past, after charges. Where to look lists the stocks where buyers or sellers stepped in.'],
  ['28 Dec 2026', 'Prices during market hours: delayed prices now arrive every 5 minutes and pages check every minute. Home, Market Today (new Today so far section), the watchlist, quote pages, Portfolio and both reports use today\'s price while NSE is open. Pages say plainly when NSE is closed and name market holidays. News refreshes every hour in market hours.'],
  ['28 Dec 2026', 'Portfolio → Enter holdings: import the holdings file from your broker (Zerodha Console, Groww, Upstox, Angel One and others, as CSV). Each line is matched by ISIN, symbol or name, and the average cost is kept for profit and loss.'],
  ['28 Dec 2026', 'Your profile: add your name, a nickname, a few words about you and a picture (or keep your Google picture). It is saved to your account and shows in the menu. Sign out is on the same page; signing out also clears your data from that device.'],
  ['28 Dec 2026', 'A new look: the home page reads like the front page of a market paper, with a headline written from the day\'s numbers, a six-month NIFTY 50 chart, movers, the news wire and your own desk. Paper Trading has an order ticket with large Buy and Sell switches. Headlines use a new typeface.'],
  ['28 Dec 2026', 'FinZoid is reorganised. The menu has four sections (Markets, Your money, Research and models, Data and more), the home page shows the market, your watchlist, portfolio and paper account, and phones get a bottom bar and a full menu. New names: Portfolio Lab is now Portfolio (its tabs are grouped into Holdings, Returns, Risk, Signals, Plan and Report), Stock Desk is Stocks, Technical Lab is Charts, My FinZoid is Watchlist, and the research pages are Volatility, Credit risk, Market risk, Valuation and Asset allocation. Options now has its own page (strategy builder, IV rank and skew, Greeks), and Calculators holds the investor profile, loan EMI and bond calculators. Old links still work.'],
  ['28 Dec 2026', 'Portfolio → Profit and loss: enter the average price you paid for each holding and see the value, profit or loss and last-day change. It uses the same holdings as the Holdings tab; holdings from the old My FinZoid tracker are moved in by themselves, with their buy prices.'],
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
