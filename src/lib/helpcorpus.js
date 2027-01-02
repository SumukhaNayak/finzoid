// What the help panel can answer, written as questions. The meaning matcher compares a question with these.
// Each item: k (what to answer with) and x (ways people ask it). Guide questions and glossary terms are added by corpus().
import { GUIDES } from './guides.js';
import { GLOSSARY } from './glossary.js';

// Questions about the site itself. k: words that point to the answer (used when the matcher is not loaded).
export const FAQ = [
  { k: ['sign', 'login', 'log', 'account', 'google', 'password'], q: 'How do I sign in?', x: ['how do i log in', 'how do i create an account', 'sign in with google'], a: 'Sign in with Google or an email link on the welcome page. Your watchlist, portfolio, paper accounts, alerts and profile are then saved to your account and appear on any device where you sign in.', l: [['Profile', '#/profile']] },
  { k: ['saved', 'backup', 'export', 'import'], q: 'Where is my data saved, and can I back it up?', x: ['will i lose my data', 'is my portfolio saved', 'move my data to another phone'], a: 'Everything you enter is kept in this browser and, when you are signed in, in your account. Watchlist → Settings and backup lets you export it to a file, import it again or clear it.', l: [['Settings and backup', '#/me/settings']] },
  { k: ['delay', 'delayed', 'realtime', 'stale', 'fresh', 'updated'], q: 'How fresh are the prices?', x: ['are prices live', 'is this real time data', 'why is the price old', 'when is the data updated'], a: 'While NSE is open, prices are delayed by up to about 15 minutes and refresh every few minutes. Outside market hours FinZoid shows the last close, and each page says which day it is from. The full evening data arrives after about 8 pm IST on weekdays.', l: [['Market Today', '#/today/brief']] },
  { k: ['advice', 'recommend', 'recommendation', 'sebi', 'tip', 'tips'], q: 'Does FinZoid give investment advice?', x: ['are you a registered adviser', 'can i trust these signals'], a: 'No. FinZoid is a student research and learning project. Rule outputs such as Add or Exit are the mechanical result of published rules, not recommendations. The author is not registered with SEBI.', l: [['Disclaimer and privacy', '#/legal']] },
  { k: ['app', 'android', 'apk', 'install', 'iphone', 'ios', 'phone', 'mobile'], q: 'Is there an app?', x: ['can i use this on my phone', 'download the android app', 'install on iphone'], a: 'On Android, install the FinZoid app file from the About page; it updates itself. On an iPhone, open the site in Safari, tap Share and then Add to Home Screen.', l: [['About', '#/about/about']] },
  { k: ['python', 'api', 'csv', 'json', 'excel', 'download data'], q: 'Can I download the data or use it in Python?', x: ['get the data into excel', 'is there an api'], a: 'Yes. Data and API lets you build a CSV or JSON of prices and returns, and the FinZoid Python library reads the same files.', l: [['Prices and returns', '#/data/builder'], ['API and Python', '#/data/api']] },
  { k: ['paper', 'virtual', 'fake'], q: 'How does paper trading work?', x: ['is the practice money real', 'how do orders fill in practice trading'], a: 'You get Rs 10 lakh of practice money for India and $10,000 for the US. Orders fill at the next price published after the order, with real charges, so the results are realistic. No real money is involved.', l: [['Paper Trading', '#/paper/trade'], ['Rules and charges', '#/paper/rules']] },
  { k: ['alert', 'alerts', 'notify', 'notification'], q: 'How do price alerts work?', x: ['tell me when a stock reaches a price', 'notify me when it falls'], a: 'Add an alert for a price or a percentage move. Alerts are checked each time you open FinZoid and on every new delayed price while it is open.', l: [['Price alerts', '#/me/alerts']] },
  { k: ['pdf', 'print'], q: 'How do I get a PDF report of my portfolio?', x: ['download a report of my holdings', 'print my portfolio analysis'], a: 'Enter your holdings in Portfolio, then open the Report tab. It makes a full report and a plain-language report as PDFs in your browser.', l: [['Portfolio report', '#/plab/report']] },
  { k: ['broker', 'zerodha', 'groww', 'upstox', 'angel', 'demat'], q: 'Can I import my holdings from my broker?', x: ['upload my zerodha holdings', 'bring my demat holdings in'], a: 'Yes. Download your holdings as a CSV from Zerodha Console, Groww, Upstox or Angel One, then use "Import from my broker" in Portfolio → Enter holdings.', l: [['Enter holdings', '#/plab/build']] },
  { k: ['author', 'contact', 'feedback', 'bug', 'made finzoid', 'who made'], q: 'Who made FinZoid, and how do I report a problem?', x: ['i found a wrong number', 'this page is broken', 'who built this site'], a: 'FinZoid is made by Sumukha K Nayak. To report a wrong number or a broken page, use "Report a problem" at the bottom of any page.', l: [['About', '#/about/about']] },
  { k: ['cost', 'free', 'pay', 'paid', 'subscription', 'charge'], only: true, q: 'Does FinZoid cost anything?', x: ['is this site free', 'do i have to pay'], a: 'No. FinZoid is free, has no adverts and does not sell anything.', l: [] },
  { k: ['theme', 'dark', 'light', 'colour', 'color'], q: 'How do I switch between dark and light?', x: ['turn on dark mode', 'the screen is too bright'], a: 'Use the sun or moon button in the top bar. Until you choose, FinZoid follows your device setting.', l: [] },
];

// Everyday ways of asking what each page answers, in addition to the page's own question.
export const EXAMPLES = {
  'today/brief': ['how is the market today', 'why is the market down today', 'top gainers and losers today', 'what moved the market'],
  'today/volfc': ['will the market be volatile tomorrow', 'how big a move to expect tomorrow', 'volatility forecast'],
  'today/flows': ['are foreigners buying indian shares', 'what are fiis doing', 'fii and dii data', 'are foreign investors selling', 'is foreign money leaving india'],
  'today/credit': ['which companies might default', 'companies in financial trouble', 'is any company close to bankruptcy'],
  'stock/quote': ['price of a share', 'how is this company doing', 'stock details and ratios'],
  'stock/analyse': ['is this a good short term trade', 'where should i put my stop loss', 'chance of hitting my target', 'i bought on margin what happens if i sell now'],
  'stock/compare': ['compare two stocks', 'which of these shares did better', 'tcs versus infosys'],
  'stock/screen': ['find cheap stocks', 'stocks with low pe and high roe', 'filter stocks by dividend yield', 'stocks where buyers stepped in today', 'write my own stock screen query', 'screen stocks with pe less than 20 and roe above 15', 'save a stock screen'],
  'stock/map': ['heatmap of the market', 'which sectors are red today'],
  'stock/rotation': ['which sectors are getting stronger', 'sector rotation'],
  'stock/season': ['best month to buy', 'does this stock do better in december', 'seasonality', 'does the market rise around festivals'],
  'stock/events': ['when is the next dividend', 'results dates this week', 'ex dividend dates'],
  'stock/liq': ['can i sell this stock easily', 'is this share illiquid', 'bid ask spread of a stock'],
  'tech/chart': ['show me a candlestick chart', 'rsi and macd of a stock', 'support and resistance levels'],
  'tech/scan': ['stocks breaking out today', 'stocks at 52 week high', 'oversold stocks', 'which shares are making new highs'],
  'tech/test': ['backtest a moving average crossover', 'does rsi strategy work', 'test my trading rule'],
  'tech/learn': ['what does rsi mean', 'how to read indicators', 'learn technical analysis'],
  'options/builder': ['payoff of a straddle', 'build an iron condor', 'how much can i make on this option', 'covered call profit'],
  'options/iv': ['are options expensive now', 'implied volatility of nifty', 'iv rank'],
  'options/greeks': ['what is delta of my option', 'how time decay hurts my option', 'option greeks'],
  'news/feed': ['latest news on a company', 'is the news good or bad', 'market headlines'],
  'news/pulse': ['is news sentiment positive', 'market mood from the news'],
  'news/study': ['do stocks move after news', 'effect of good news on price'],
  'plab/build': ['add my holdings', 'track my portfolio', 'enter the shares i own'],
  'plab/track': ['how much profit have i made', 'my gains and losses on each holding', 'profit and loss of my portfolio'],
  'plab/intel': ['anything i should know about my stocks today', 'news on my holdings'],
  'plab/perf': ['has my portfolio done better than nifty', 'what return did my portfolio give', 'is my portfolio performing well'],
  'plab/score': ['rate my portfolio', 'is my portfolio good', 'portfolio score out of 10', 'is my portfolio diversified', 'is my money spread out enough'],
  'plab/down': ['how does my portfolio fall when the market falls', 'downside risk of my portfolio'],
  'plab/risk': ['is my portfolio risky', 'how much can i lose', 'value at risk of my portfolio', 'worst day loss'],
  'plab/stress': ['what if covid crash happens again', 'my portfolio in 2008 crisis', 'market crash impact on my holdings'],
  'plab/liq': ['how fast can i sell my portfolio', 'can i exit all my holdings quickly'],
  'plab/vol': ['how much will my portfolio move tomorrow', 'portfolio volatility'],
  'plab/climate': ['carbon footprint of my portfolio', 'is my portfolio green'],
  'plab/signals': ['should i hold or exit my stocks', 'signals for my holdings', 'which of my stocks look weak'],
  'plab/sbt': ['would trading signals have beaten buy and hold'],
  'plab/outlook': ['what will my portfolio be worth next year', 'future value of my portfolio'],
  'plab/actions': ['what should i change in my portfolio', 'too much in one stock', 'too many stocks from one sector'],
  'plab/opt': ['best weights for my stocks', 'optimise my portfolio', 'better allocation of my holdings'],
  'plab/rebal': ['how many shares to buy to rebalance', 'rebalance my portfolio'],
  'plab/sip': ['sip for 10 years', 'how much would a monthly sip have become', 'sip returns calculator', 'what would 5000 a month have grown to'],
  'plab/goal': ['will i have 1 crore by retirement', 'how much to save for my child education', 'can i reach my target'],
  'plab/report': ['pdf report of my portfolio'],
  'paper/trade': ['practice trading', 'trade with virtual money', 'learn trading without losing money', 'demo trading account'],
  'paper/history': ['my practice trades', 'capital gains tax on my trades'],
  'me/watch': ['my watchlist', 'follow a few stocks'],
  'me/alerts': ['set a price alert', 'alert me when nifty falls'],
  'plan/planner': ['how should i invest', 'where to invest my money', 'i am new to investing', 'how much in equity and gold'],
  'plan/loans': ['home loan emi', 'should i prepay my loan', 'emi calculator', 'car loan interest'],
  'plan/bonds': ['bond price and yield', 'what happens to bonds when rates rise', 'bond duration'],
  'options/oi': ['open interest analysis', 'nifty max pain', 'put call ratio today', 'where is support and resistance from options', 'oi change by strike', 'expected move this week', 'does max pain work'],
  'plan/retire': ['retirement calculator', 'how much do i need to retire', 'fire number india', 'am i saving enough for retirement', 'retirement corpus', 'early retirement plan'],
  'plab/div': ['how much dividend will i get', 'dividends from my portfolio', 'dividend income of my holdings', 'when is the next ex dividend date for my stocks', 'my dividend yield'],
  'plan/rentbuy': ['rent vs buy', 'should i buy a house or rent', 'is buying a flat worth it', 'rent or buy calculator', 'buy home or invest in mutual funds'],
  'plan/small': ['ppf calculator', 'ppf interest rate', 'sukanya samriddhi calculator', 'nsc maturity value', 'senior citizen savings scheme interest', 'post office monthly income scheme', 'kvp doubling', 'ppf vs fd'],
  'plan/charges': ['brokerage calculator', 'how much stt will i pay', 'charges on intraday trade', 'position size calculator', 'how many shares should i buy with a stop loss', 'breakeven after charges', 'f&o charges calculator'],
  'plan/goals': ['goal planner', 'sip for child education', 'how much sip for a house down payment', 'plan several financial goals', 'sip needed for a goal', 'save for my child college'],
  'plan/swp': ['swp calculator', 'systematic withdrawal plan tax', 'how long will my money last', 'monthly income from mutual funds', 'safe withdrawal rate india', 'swp vs fixed deposit'],
  'tax/income': ['old or new tax regime', 'which tax regime is better for me', 'how much income tax will i pay', 'income tax calculator', 'is 12 lakh salary tax free', 'hra exemption', 'tax on my salary'],
  'tax/gains': ['capital gains tax on shares', 'how much tax on my stock profits', 'ltcg stcg calculation', 'tax on selling shares', 'upload zerodha tradebook', 'grandfathering 31 january 2018', 'schedule 112a'],
  'tax/harvest': ['tax loss harvesting', 'save tax on shares', 'book losses to save tax', 'use 1.25 lakh ltcg exemption', 'sell and buy back shares for tax'],
  'algo/lab': ['backtest a trading strategy', 'does momentum investing work in india', 'test a moving average strategy', 'rsi strategy backtest', 'pairs trading', 'can i test my own trading rule', 'does the 200 day moving average work'],
  'algo/compare': ['which trading strategy is best', 'compare trading strategies', 'is this strategy just luck', 'combine strategies'],
  'algo/results': ['does the algo make money', 'trading bot results', 'machine learning stock picks'],
  'algo/live': ['how is the algo doing now', 'live paper results of the trading system'],
  'vol/race': ['best volatility model for nifty', 'garch versus har'],
  'vol/events': ['does the market move more on budget day', 'rbi policy day volatility'],
  'credit/merton': ['probability that a company defaults', 'default risk from share price'],
  'credit/ecl': ['rbi expected credit loss rules', 'ecl provisions for banks'],
  'climate/rank': ['which companies pollute the most', 'carbon emissions of indian companies', 'esg data'],
  'climate/carbon': ['effect of a carbon tax on profits'],
  'risk/var': ['which var method is best', 'var backtest'],
  'corp/engine': ['is this stock overvalued', 'fair value of a company', 'dcf valuation', 'what growth does the price assume'],
  'corp/ma': ['does this merger add to earnings', 'acquisition analysis'],
  'corp/capex': ['is this project worth doing', 'npv and irr of a plant'],
  'invest/regime': ['is the market in a bear phase', 'market regime now'],
  'data/builder': ['download historical prices', 'get price data as csv'],
  'data/fo': ['option chain of nifty', 'futures open interest'],
  'data/mf': ['compare mutual funds', 'best performing index fund', 'mutual fund returns'],
  'data/capm': ['beta of a stock', 'alpha of a stock against nifty'],
  'about/new': ['what is new on finzoid', 'latest changes'],
  'about/glossary': ['meaning of a finance word', 'finance dictionary'],
  'profile': ['change my name', 'change my profile picture', 'sign out'],
  'tools': ['list of all tools', 'what can finzoid do'],
};

// Every item the matcher knows, as {k, x}. k: 'g:page/tab', 'f:<faq index>' or 't:<glossary term>'.
export function corpus() {
  const out = [];
  for (const [key, G] of Object.entries(GUIDES)) if (key) out.push({ k: 'g:' + key, x: [G.q, ...(EXAMPLES[key] || [])] });
  FAQ.forEach((f, i) => out.push({ k: 'f:' + i, x: [f.q, ...(f.x || [])] }));
  for (const [t] of GLOSSARY) {
    const nm = t.split(' (')[0], ab = (t.match(/\(([^)]+)\)/) || [])[1];
    out.push({ k: 't:' + t, x: [nm, 'what is ' + nm.toLowerCase(), ...(ab && ab.length <= 12 ? ['what is ' + ab] : [])] });
  }
  return out;
}
