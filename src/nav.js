// The site map: sections in the sidebar, the pages in each, and the tabs of each page.
// A tab is [id, label, source module, source tab, group]. The source module and tab default to the
// page's own module and the same id, so a tab can be shown under a different page from the file that draws it.
// Old addresses (for example #/stock/options) are sent to the new place by ALIAS below.

export const LOAD = {
  overview: () => import('./modules/overview.js'),
  today: () => import('./modules/today.js'),
  stock: () => import('./modules/stock.js'),
  tech: () => import('./modules/tech.js'),
  news: () => import('./modules/news.js'),
  plab: () => import('./modules/plab.js'),
  paper: () => import('./modules/paper.js'),
  me: () => import('./modules/me.js'),
  invest: () => import('./modules/invest.js'),
  risk: () => import('./modules/risk.js'),
  algo: () => import('./modules/algo.js'),
  vol: () => import('./modules/vol.js'),
  credit: () => import('./modules/credit.js'),
  climate: () => import('./modules/climate.js'),
  corp: () => import('./modules/corp.js'),
  data: () => import('./modules/portal.js'),
  about: () => import('./modules/about.js'),
  legal: () => import('./modules/legal.js'),
  profile: () => import('./modules/profile.js'),
  tools: () => import('./modules/tools.js'),
  tax: () => import('./modules/tax.js'),
  optoi: () => import('./modules/options_oi.js'),
  retire: () => import('./modules/retire.js'),
  tradecalc: () => import('./modules/tradecalc.js'),
  smallsav: () => import('./modules/smallsav.js'),
  rentbuy: () => import('./modules/rentbuy.js'),
};

export const SECTIONS = [
  { id: 'home', label: null, items: [
    { id: '', mod: 'overview', label: 'Home', icon: 'home', key: '1', sub: '', tabs: [['home', 'Home']] },
  ] },
  { id: 'markets', label: 'Markets', items: [
    { id: 'today', mod: 'today', label: 'Market Today', icon: 'today', key: 't',
      sub: 'What happened in Indian markets today, the risk forecast for tomorrow, big investors\' positions and companies under credit stress. Updated every weekday evening.',
      tabs: [['brief', 'Summary'], ['volfc', 'Volatility forecast'], ['flows', 'FII and DII'], ['credit', 'Credit watch']] },
    { id: 'stock', mod: 'stock', label: 'Stocks', icon: 'stock', key: 'q',
      sub: 'Look up any NIFTY 500 stock or ETF, analyse it before a short trade (dividends, delivery, futures, news, odds of a profit target), compare, screen and see which sectors are moving.',
      tabs: [['quote', 'Quote'], ['analyse', 'Analysis'], ['compare', 'Compare'], ['screen', 'Screener'], ['map', 'Market map'], ['rotation', 'Sector rotation'], ['season', 'Seasonality'], ['events', 'Results calendar'], ['liq', 'Liquidity']] },
    { id: 'tech', mod: 'tech', label: 'Charts', icon: 'tech', key: 'c',
      sub: 'Price charts with indicators explained in plain words, a daily scanner for chart setups and a tester for trading rules.',
      tabs: [['chart', 'Chart'], ['scan', 'Scanner'], ['test', 'Strategy tester'], ['learn', 'How to read charts']] },
    { id: 'options', mod: 'stock', label: 'Options', icon: 'options', key: 'o',
      sub: 'Build option strategies on real NSE prices, see where open interest is building, which options are cheap or expensive, and how each Greek moves.',
      tabs: [['builder', 'Strategy builder', 'stock', 'options'], ['oi', 'Open interest', 'optoi', 'oi'], ['iv', 'IV rank and skew', 'today', 'iv'], ['greeks', 'Greeks', 'risk', 'options']] },
    { id: 'news', mod: 'news', label: 'News', icon: 'news', key: '7',
      sub: 'Indian market headlines, the tone of each one, a daily mood index and whether news really moves prices.',
      tabs: [['feed', 'Latest'], ['pulse', 'Mood index'], ['study', 'Does news move prices?'], ['analyse', 'Score a headline'], ['label', 'Test the models']] },
  ] },
  { id: 'money', label: 'My money', items: [
    { id: 'plab', mod: 'plab', label: 'Portfolio', icon: 'plab', key: 'p',
      sub: 'Enter what you hold and see its returns, risk, signals and a full report. Saved to your account.',
      tabs: [
        ['build', 'Enter holdings', null, null, 'Holdings'], ['track', 'Profit and loss', null, null, 'Holdings'], ['intel', 'Holdings check', null, null, 'Holdings'],
        ['perf', 'Performance', null, null, 'Returns'], ['score', 'Score', null, null, 'Returns'], ['down', 'Downside', null, null, 'Returns'], ['div', 'Dividends', null, null, 'Returns'],
        ['risk', 'Risk and VaR', null, null, 'Risk'], ['stress', 'Stress tests', null, null, 'Risk'], ['liq', 'Liquidity', null, null, 'Risk'], ['vol', 'Volatility forecast', null, null, 'Risk'], ['climate', 'Climate', null, null, 'Risk'],
        ['signals', 'Signals', null, null, 'Signals'], ['sbt', 'Signal backtest', null, null, 'Signals'], ['outlook', 'Outlook', null, null, 'Signals'], ['actions', 'Decisions', null, null, 'Signals'],
        ['opt', 'Optimise', null, null, 'Plan'], ['rebal', 'Rebalance', null, null, 'Plan'], ['sip', 'SIP backtest', null, null, 'Plan'], ['goal', 'Goal planner', null, null, 'Plan'],
        ['report', 'Report (PDF)', null, null, 'Report'],
      ] },
    { id: 'paper', mod: 'paper', label: 'Paper Trading', icon: 'paper', key: 'x',
      sub: 'Trade Indian and US stocks with virtual money at real prices, with real charges. No real money changes hands.',
      tabs: [['trade', 'Trade'], ['history', 'History and results'], ['rules', 'Rules and charges']] },
    { id: 'me', mod: 'me', label: 'Watchlist', icon: 'me', key: '0',
      sub: 'Stocks you follow and your price alerts, saved to your account.',
      tabs: [['watch', 'Watchlist'], ['alerts', 'Price alerts'], ['settings', 'Settings and backup']] },
    { id: 'plan', mod: 'invest', label: 'Calculators', icon: 'calc', key: 'k',
      sub: 'Everyday money tools: plan for retirement and goals, compare PPF, bonds, loans and buying a home, and work out the charges and size of a trade.',
      tabs: [
        ['planner', 'Investor profile', 'invest', 'planner', 'Plan'], ['retire', 'Retirement', 'retire', 'retire', 'Plan'], ['goals', 'Goals', 'retire', 'goals', 'Plan'], ['swp', 'Withdrawal plan (SWP)', 'retire', 'swp', 'Plan'],
        ['small', 'PPF and small savings', 'smallsav', 'small', 'Save and borrow'], ['bonds', 'Bond calculator', 'invest', 'bonds', 'Save and borrow'], ['loans', 'Loans and EMI', 'invest', 'loans', 'Save and borrow'], ['rentbuy', 'Rent or buy', 'rentbuy', 'rentbuy', 'Save and borrow'],
        ['charges', 'Trade charges and size', 'tradecalc', 'charges', 'Trading'],
      ] },
    { id: 'tax', mod: 'tax', label: 'Tax', icon: 'tax', key: 'i',
      sub: 'Old or new regime with your capital gains, the capital gains in your broker\'s tradebook, and legal ways to lower this year\'s tax on shares. Worked out on your device.',
      tabs: [['income', 'Old or new regime'], ['gains', 'Capital gains from trades'], ['harvest', 'Tax harvesting']] },
  ] },
  { id: 'research', label: 'Research', fold: true, items: [
    { id: 'algo', mod: 'algo', label: 'Algo Trader', icon: 'algo', key: 'a',
      sub: 'Test 18 trading strategies, 17 of them from published research, with your own settings, compare them, and follow a machine-learning system that is paper-traded every evening.',
      tabs: [['lab', 'Strategy lab'], ['compare', 'Compare strategies'], ['results', 'ML system backtest'], ['live', 'Live paper trading'], ['model', 'The model'], ['how', 'How it works']] },
    { id: 'vol', mod: 'vol', label: 'Volatility', icon: 'vol', key: '2',
      sub: 'Research on how rough Indian index volatility is, how long news is remembered, and which forecast works best.' },
    { id: 'credit', mod: 'credit', label: 'Credit risk', icon: 'credit', key: '3',
      sub: 'Default probabilities for NSE companies from their share prices, a sample loan book, and RBI\'s expected credit loss rules from 2027.' },
    { id: 'climate', mod: 'climate', label: 'Climate', icon: 'climate', key: 'e',
      sub: 'How much each listed Indian company emits, how it compares with its sector, and what a carbon price would do to its profit. From the companies\' own SEBI reports.',
      tabs: [['rank', 'Emissions ranking'], ['carbon', 'Carbon price test'], ['how', 'How it works']] },
    { id: 'risk', mod: 'risk', label: 'Market risk', icon: 'risk', key: '4',
      sub: 'Value at risk and expected shortfall tested on 18 Indian and global series since 2015, correlations in calm and stress, and stress tests.',
      tabs: [['var', 'VaR backtest'], ['corr', 'Correlation regimes'], ['stress', 'Portfolio stress']] },
    { id: 'corp', mod: 'corp', label: 'Valuation', icon: 'corp', key: '5',
      sub: 'Value a company, find what its share price assumes, price a merger and appraise a project with its real options.' },
    { id: 'invest', mod: 'invest', label: 'Asset allocation', icon: 'invest', key: '6',
      sub: 'Portfolio optimisers tested out of sample on Indian assets since 2015, and a monitor of the market regime.',
      tabs: [['optimizer', 'Portfolio optimiser'], ['regime', 'Market regime']] },
  ] },
  { id: 'more', label: 'Learn and data', items: [
    { id: 'data', mod: 'data', label: 'Data and API', icon: 'data', key: '8',
      sub: 'Clean Indian market data to download as CSV or JSON, the formulas behind it, and the FinZoid Python library.' },
    { id: 'about', mod: 'about', label: 'About', icon: 'about', key: '9',
      sub: 'Who built FinZoid, the research behind it, what is new and a glossary of terms.',
      tabs: [['about', 'About'], ['research', 'Research findings', 'overview', 'research'], ['new', "What's new"], ['glossary', 'Glossary']] },
  ] },
];

export const HIDDEN = [{ id: 'tools', mod: 'tools', label: 'All tools', icon: 'grid', sub: 'Every tool in FinZoid, the question it answers, what you give it and what you get back.' },
  { id: 'legal', mod: 'legal', label: 'Disclaimer and privacy', sub: 'How FinZoid may be used, what it keeps about you, and where its data comes from.' },
  { id: 'profile', mod: 'profile', label: 'Profile', icon: 'me', sub: 'Your name, nickname, picture and a few words about you, saved to your account. Sign out here.' }];

// One line per page for the menus and the tools page: the question the page answers.
export const ASK = {
  '': 'Today\'s market at a glance, and where to start',
  today: 'What happened in the market today?',
  stock: 'Look up any share: price, analysis, compare, screen',
  tech: 'What does the price chart say?',
  options: 'What would an option strategy pay?',
  news: 'What is the news saying, and is it good or bad?',
  plab: 'How is my portfolio doing, and how risky is it?',
  paper: 'Practise buying and selling with virtual money',
  me: 'Follow stocks and set price alerts',
  plan: 'EMI, bond price and the right asset mix',
  tax: 'Which tax regime is better, and what tax is due on my trades?',
  algo: 'Would a trading rule have beaten the market, and is it luck?',
  vol: 'How rough is market volatility, and which forecast wins?',
  credit: 'How likely is a company to default?',
  climate: 'Which companies emit most, and what a carbon price costs',
  risk: 'How much could a portfolio lose on a bad day?',
  corp: 'What is a company worth, and is a merger worth it?',
  invest: 'Do portfolio optimisers work on Indian assets?',
  data: 'Download clean Indian market data, or use it in Python',
  about: 'Who made FinZoid, what is new, and a glossary',
  tools: 'Every tool and the question it answers',
};
// What each page needs from you and what it gives back (the tools page).
export const GIVES = {
  today: ['Nothing', 'The day\'s moves, tomorrow\'s risk, FII and DII positions'],
  stock: ['A company name or symbol', 'Price, ratios, risk, news, peers and a trade planner'],
  tech: ['A symbol and a period', 'A chart with indicators read in plain words'],
  options: ['An index or stock and a strategy', 'Profit or loss at expiry, breakevens and Greeks'],
  news: ['Nothing, or a word to search', 'Headlines with their tone and the market mood'],
  plab: ['Your holdings and quantities', 'Returns, risk, a score out of 10 and a PDF report'],
  paper: ['A symbol, a quantity and Buy or Sell', 'Fills at real delayed prices with real charges'],
  me: ['Stocks to follow, alert prices', 'Moves of your list and alerts when prices are hit'],
  plan: ['Loan, bond or personal details', 'EMI and prepayment savings, bond prices, a model mix'],
  tax: ['Your income, or your broker\'s tradebook file', 'Tax in both regimes, capital gains by sale and ways to lower the tax'],
  algo: ['A strategy and its settings', 'Its past return, risk, trades and a test for luck'],
  vol: ['An index and a few settings', 'Roughness estimates and forecast comparisons'],
  credit: ['A company or loan book settings', 'Default probabilities, losses and RBI provisions'],
  climate: ['A sector or a carbon price', 'Emission rankings and the cost to profits'],
  risk: ['A series and a method', 'VaR backtests, correlations and stress tests'],
  corp: ['Revenue, margins and the cost of capital', 'Value per share, merger EPS and project NPV'],
  invest: ['A split date and weight limits', 'Optimised weights tested on later data'],
  data: ['The series and dates you want', 'CSV or JSON files, statistics and the Python library'],
  about: ['Nothing', 'Background, research findings and a glossary'],
};

export const ITEMS = [...SECTIONS.flatMap((s) => s.items.map((i) => ({ ...i, section: s }))), ...HIDDEN.map((i) => ({ ...i, hidden: true, section: null }))];
export const findItem = (id) => ITEMS.find((i) => i.id === id);

// Tabs of a page, filled in from the module's own list when the page does not set them.
export function tabsOf(item, meta) {
  const raw = item.tabs || (meta?.tabs || []).map(([id, label]) => [id, label]);
  return raw.map(([id, label, src, srcTab, group]) => ({ id, label, src: src || item.mod, srcTab: srcTab || id, group: group || null }));
}

// Old address (module/tab) -> new address (page/tab), for tabs that moved to another page.
export const ALIAS = {};
for (const it of ITEMS) for (const t of it.tabs || []) {
  const [id, , src, srcTab] = t;
  const s = src || it.mod, st = srcTab || id;
  const oldPage = ITEMS.find((x) => x.mod === s && (x.id === s || (s === 'data' && x.id === 'data')))?.id ?? s;
  if (oldPage !== it.id || st !== id) ALIAS[`${oldPage}/${st}`] = `${it.id}/${id}`;
}
// Moved by hand: the old tracker is now Portfolio → Profit and loss; the old home page name
ALIAS['me/port'] = 'plab/track';
ALIAS['overview'] = '';
