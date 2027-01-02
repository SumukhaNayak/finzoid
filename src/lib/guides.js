// "How to use this page": for every page and tab, the question it answers, three steps and how to read the result.
// A step is [target, text]. The target tells the guide which part of the page to point at when the step is clicked:
// 'in' the first control, 'go' the main button, 'out' the first key figures or chart, 'tbl' the first table, or null.
// Keys are 'page/tab' (the page alone for pages with one tab).

export const GUIDES = {
  '': {
    q: 'What is the market doing, and where do I start?',
    steps: [[null, 'Read the headline and the chart for the last session of the NIFTY 50.'], [null, 'Pick a question under "What would you like to do?" to open the right tool.'], [null, 'Use the search box at the top for any stock, fund or tool.']],
  },

  // Markets ------------------------------------------------------------------
  'today/brief': {
    q: 'What happened in Indian markets today?',
    steps: [['out', 'Read the index moves and breadth at the top.'], [null, 'Scroll to the gainers, losers and sector moves.'], [null, 'The risk figures at the end say how large tomorrow\'s moves may be.']],
    read: 'Breadth is how many stocks rose against how many fell. A 1-day VaR of 1.5% means a fall bigger than 1.5% is expected on about 1 day in 100.',
  },
  'today/volfc': {
    q: 'How much is the market likely to move tomorrow?',
    steps: [['in', 'Choose the index.'], ['out', 'Read the forecast of each model for the next day.'], [null, 'The scoreboard shows which model has been closest so far.']],
    read: 'Volatility here is the expected size of a daily move, stated for a year. Divide it by 16 for a rough daily figure: 16% a year is about 1% a day.',
  },
  'today/flows': {
    q: 'Are foreign and Indian institutions betting on a rise or a fall?',
    steps: [['out', 'Read the share of index futures each group holds long.'], ['in', 'Pick a participant to see its history.'], [null, 'Compare with the index to see whether the group was right.']],
    read: 'Above 50% long means the group holds more bought futures than sold ones. FII is foreign institutions, DII is Indian institutions such as mutual funds.',
  },
  'today/credit': {
    q: 'Which listed companies are showing signs of credit stress?',
    steps: [['out', 'Read how many companies crossed the warning lines.'], ['tbl', 'The first table lists the biggest rises in default probability.'], [null, 'Click a company to see its default probability month by month.']],
    read: 'PD is the chance of default within a year, worked out from the share price and debt (the Merton model). A PD that rises 2.5 times in six months is the early warning used here.',
  },
  'stock/quote': {
    q: 'What is this stock doing, and how does it compare?',
    steps: [['in', 'Type a company name or symbol, for example TCS, and press Enter.'], ['out', 'Read the price, the 52-week range and the ratios.'], [null, 'Scroll for returns, risk, emissions, options, news and peers.']],
    read: 'Price to earnings is the price divided by a year of profit per share. Beta above 1 means the stock has moved more than the NIFTY 50. The star adds it to your watchlist.',
  },
  'stock/analyse': {
    q: 'Should I look closer at a short trade in this stock?',
    steps: [['in', 'Pick the stock.'], [null, 'Enter your shares and buy price under "Your position" if you hold it, or leave it empty.'], [null, 'Set a profit target in the short-trade planner and read the past hit rate.']],
    read: 'The hit rate counts how often, in this stock\'s own past, the target was reached before the stop-loss. It is history, not a forecast. The PDF button makes a full report.',
  },
  'stock/compare': {
    q: 'How have these stocks done against each other?',
    steps: [['in', 'Type two to four symbols.'], [null, 'Choose the period.'], ['out', 'Read the growth of 100, the falls and the table side by side.']],
    read: 'Growth of 100 starts every stock at 100 on the first day, so the lines show returns and not prices. Correlation near 1 means two stocks moved together.',
  },
  'stock/screen': {
    q: 'Which stocks meet my conditions?',
    steps: [['in', 'Type a screen such as pe < 20 AND roe > 15, pick an example, or set the limits in the boxes.'], ['out', 'Read how many companies pass and their medians.'], ['tbl', 'Sort the table by any column, save the screen, or download it as CSV.']],
    read: 'Percent fields are typed in percent, so roe > 15 means 15%. An empty box means no limit. A screen gives a reading list, not a verdict.',
  },
  'stock/map': {
    q: 'Which stocks and sectors are up or down?',
    steps: [['in', 'Choose what the colour shows: today, a longer period, or a reading such as RSI.'], [null, 'Switch between NIFTY 100 and NIFTY 500.'], ['out', 'Each tile is a company. Its size is its market value, and its colour is the move.']],
    read: 'Green is up and red is down. Click a tile to open that stock.',
  },
  'stock/rotation': {
    q: 'Which sectors are gaining strength against the market?',
    steps: [['in', 'Choose how many weeks of tail to show.'], ['out', 'Find each sector on the chart.'], [null, 'Read the table of sector returns below.']],
    read: 'Right of centre means stronger than the NIFTY 50, and above centre means that strength is rising. Sectors tend to move clockwise through the four corners.',
  },
  'stock/season': {
    q: 'Has this stock done better in some months than others?',
    steps: [['in', 'Pick a stock or index.'], ['out', 'Read the average return of each calendar month.'], [null, 'Check the day-of-the-week table below.']],
    read: 'With about ten years of data, each month has only ten cases, so many patterns are chance.',
  },
  'stock/events': {
    q: 'When do companies report results and pay dividends?',
    steps: [['out', 'See how many companies report in the next 60 days.'], ['tbl', 'Read the list of coming results and their implied moves.'], [null, 'Scroll to the ex-dividend dates.']],
    read: 'The implied move is the size of move the options market expects around the result. On the ex-date the price usually falls by about the dividend.',
  },
  'stock/liq': {
    q: 'How easy is it to buy or sell this stock without moving its price?',
    steps: [['in', 'Pick a group, a sector, or a single stock in the table.'], [null, 'Enter the amount you would sell and the largest share of a day\'s volume you would trade.'], ['out', 'Read the traded value, the cost estimate and the grade.']],
    read: 'Grade A is the easiest to trade and E the hardest. The spread estimates come from daily prices and overstate spreads of very liquid stocks.',
  },
  'tech/chart': {
    q: 'What does the price chart say about this stock?',
    steps: [['in', 'Pick a stock and a period.'], [null, 'Switch indicators on or off above the chart.'], ['out', 'Read what each rule says now, in plain words, below the chart.']],
    read: 'Indicators are formulas on past prices. Research finds most of them have little or no edge after costs, and the learning tab explains each one.',
  },
  'tech/scan': {
    q: 'Which stocks show a chart setup today?',
    steps: [['in', 'Pick the group of stocks.'], [null, 'Choose the setup to show, for example a new 52-week high.'], ['tbl', 'Read the matches and click one to open its chart.']],
    read: 'Breadth at the top shows how much of the market is above its 200-day average, a common test of a healthy market.',
  },
  'tech/test': {
    q: 'Would a trading rule have made money on this stock?',
    steps: [['in', 'Pick a stock and a rule, then set its settings and stops.'], ['out', 'Read the return a year, the Sharpe ratio and the worst fall against buying and holding.'], [null, 'Check "Is the setting lucky?" and the same rule on every NIFTY 100 stock.']],
    read: 'Charges are taken on every trade. If a rule only works for one exact setting or one stock, it is probably luck.',
  },
  'tech/learn': {
    q: 'How do I read chart indicators?',
    steps: [[null, 'Read what each indicator measures.'], [null, 'Read what the research says about it.'], [null, 'Use the last part for how to test an idea honestly.']],
  },
  'options/builder': {
    q: 'What would this option strategy pay at expiry?',
    steps: [['in', 'Choose the underlying, an expiry and a strategy.'], ['out', 'Read the most it can make, the most it can lose and the breakevens.'], [null, 'Change the legs in the table to build your own.']],
    read: 'The solid line is profit or loss at expiry and the dashed line is today. Prices are real NSE option prices from the last evening. The chance of a profit is worked out from option prices, so it is not a forecast.',
  },
  'options/iv': {
    q: 'Are options on this stock cheap or expensive now?',
    steps: [['out', 'Read the implied volatility and its rank for NIFTY.'], ['tbl', 'Find any F&O stock in the table, or type in the filter.'], [null, 'Compare implied volatility with what the stock has really moved.']],
    read: 'IV rank is where today\'s implied volatility sits in its past-year range: 0 is the lowest, 100 the highest. Implied above realised volatility means options cost more than recent moves justify.',
  },
  'options/greeks': {
    q: 'How does an option position react to price, time and volatility?',
    steps: [['in', 'Pick a strategy and set the NIFTY level, volatility and days to expiry.'], ['out', 'Read the Greeks of the whole position.'], [null, 'Choose a Greek for the charts, and move the sliders to see its change.']],
    read: 'Delta is the rupee change for a 1-point move in NIFTY. Theta is the value lost per day. Vega is the change for a 1-point rise in implied volatility.',
  },
  'news/feed': {
    q: 'What is the news saying, and is it good or bad?',
    steps: [['in', 'Search, or filter by theme, tone, source and period.'], ['out', 'Read the market mood at the top.'], ['tbl', 'Each headline shows its tone and, for companies, how the stock moved.']],
    read: 'Tone runs from −1 (negative) to +1 (positive) and comes from the FinBERT language model and a finance word list. Both can misread a headline.',
  },
  'news/pulse': {
    q: 'Does the daily mood of the news follow the market?',
    steps: [['out', 'Compare the daily news tone with the NIFTY 50.'], ['in', 'Switch between the same day and the next day.'], [null, 'Scroll for sector tone and economic themes.']],
  },
  'news/study': {
    q: 'Do prices really move on good or bad news?',
    steps: [['out', 'Read the average abnormal return after positive, negative and neutral news.'], [null, 'Read the method.'], ['tbl', 'Check each measured case in the table.']],
    read: 'An abnormal return is the stock\'s move minus what the market move alone would predict.',
  },
  'news/analyse': {
    q: 'How would the models score my own text?',
    steps: [['in', 'Type or paste a headline or paragraph.'], ['out', 'Read the score and the reading.'], [null, 'The marked words show what the word list counted as positive or negative.']],
  },
  'news/label': {
    q: 'Do the sentiment models agree with a person?',
    steps: [['go', 'Read the headline and press Negative, Neutral or Positive (keys 1, 2, 3).'], [null, 'Label a few more.'], ['out', 'Read how often each model agreed with you.']],
  },

  // Your money -----------------------------------------------------------------
  'plab/build': {
    q: 'What do I own, and how has it done?',
    steps: [['in', 'Type a stock or fund and the number of shares or units, then press Add. You can also start from a ready mix or import your broker\'s CSV.'], [null, 'Pick the history period at the top.'], ['out', 'Read the return, volatility and worst fall. The other tabs analyse the same holdings.']],
    read: 'Return a year (CAGR) is the yearly growth rate. Volatility is the usual size of swings in a year. Worst fall is the biggest drop from a high. Everything is saved to your account.',
  },
  'plab/track': {
    q: 'How much have I made or lost on what I hold?',
    steps: [['in', 'Enter your buy price for each holding.'], ['out', 'Read the value, the money invested and the profit or loss.'], [null, 'The last-day column shows the move since the last close.']],
  },
  'plab/intel': {
    q: 'Is anything in my portfolio that needs attention today?',
    steps: [['out', 'Read the alerts at the top.'], ['tbl', 'Check each holding\'s move, trend and news.'], [null, 'Open Stocks → Analysis for a closer look at any holding.']],
  },
  'plab/perf': {
    q: 'Has my portfolio beaten the NIFTY 50?',
    steps: [['out', 'Compare the growth of Rs 100 with the NIFTY 50.'], [null, 'Read the drawdown and the calendar years.'], ['tbl', 'All 69 measures are in the table, and monthly returns are below.']],
    read: 'Sharpe ratio is the return above a safe rate per unit of risk: above 1 is good. Alpha is the return the market move does not explain.',
  },
  'plab/score': {
    q: 'How good is my portfolio, out of 10?',
    steps: [['out', 'Read the long-term, short-term and overall scores.'], [null, 'Each bar shows the points earned out of the most possible.'], [null, 'The last part explains every rule behind the score.']],
    read: 'The score is a set of rules on return, risk, spread of holdings and costs. It is a check-up, not advice.',
  },
  'plab/down': {
    q: 'How does my portfolio behave on bad days?',
    steps: [['out', 'Read the downside beta and the worst three months.'], [null, 'The scatter shows each day of the portfolio against the NIFTY 50.'], ['tbl', 'Find which holdings fall most when the market falls.']],
    read: 'A downside beta of 1.2 means the portfolio has fallen about 1.2% for each 1% fall in the NIFTY 50.',
  },
  'plab/risk': {
    q: 'How much could I lose in one bad day?',
    steps: [['in', 'Check the portfolio value.'], ['out', 'Read the 1-day VaR and expected shortfall.'], [null, 'Scroll to see which holdings bring most of the risk.']],
    read: 'A 1-day VaR 99% of Rs 20,000 means a loss bigger than Rs 20,000 is expected on about 1 day in 100. Expected shortfall is the average loss on those worst days.',
  },
  'plab/stress': {
    q: 'What would past crashes do to my portfolio today?',
    steps: [['out', 'Read the worst replayed crisis and its loss in rupees.'], ['tbl', 'Compare every crisis with the NIFTY 50.'], [null, 'Click a crisis to see each holding in it.']],
  },
  'plab/liq': {
    q: 'How long would it take to sell everything?',
    steps: [['in', 'Check the value and the largest share of a day\'s volume you would trade.'], ['out', 'Read the days to sell and the cost.'], ['tbl', 'See which holdings would be slowest.']],
  },
  'plab/vol': {
    q: 'How much is my portfolio likely to swing tomorrow?',
    steps: [['out', 'Read tomorrow\'s forecast from three models.'], [null, 'The chart shows past forecasts against what happened.'], [null, 'The score says which model did best on the last 250 days.']],
  },
  'plab/climate': {
    q: 'How carbon-heavy is my portfolio?',
    steps: [['out', 'Read the weighted carbon intensity against the NIFTY 100.'], [null, 'See which holdings bring most of the emissions.'], ['tbl', 'Check each holding in the table.']],
    read: 'Carbon intensity is tonnes of CO2e per Rs crore of revenue, from the companies\' own SEBI filings. Banks and IT firms are low, cement and power are high.',
  },
  'plab/signals': {
    q: 'What do simple trading rules say about each holding?',
    steps: [['in', 'Choose a set of rules: trend follower, swing trader or risk manager.'], ['out', 'Read the output for each holding: Add, Hold, Watch, Trim or Exit.'], [null, 'Enter buy dates and prices to use your own stop-loss.']],
    read: 'These are outputs of fixed rules, not advice.',
  },
  'plab/sbt': {
    q: 'Would the rules have done better than holding?',
    steps: [['in', 'Choose how far back to test.'], ['out', 'Compare holding everything with the automated system and the technical rules.'], ['tbl', 'Read the trades each plan would have made.']],
  },
  'plab/outlook': {
    q: 'What might my portfolio be worth in a year?',
    steps: [['out', 'Read the middle outcome and the chance of a loss.'], [null, 'The fan chart shows the range of outcomes.'], [null, 'Scroll for market scenarios and the sector mix.']],
    read: 'The range comes from reshuffling past returns many times. It shows how wide outcomes can be, not where the market will go.',
  },
  'plab/actions': {
    q: 'What should I review in my portfolio?',
    steps: [['out', 'Read the scorecard.'], ['tbl', 'Go through the decision list from the top.'], [null, 'Each item says which rule raised it.']],
  },
  'plab/opt': {
    q: 'Could a different mix of the same holdings give better risk and return?',
    steps: [['in', 'Set the largest weight allowed in one holding.'], ['out', 'Each dot is a random mix. The marked mixes are the best ones.'], ['go', 'Press Use to load a mix, then check it in the other tabs.']],
    read: 'Optimisers fit the past, so a mix that was best before is often not best next year.',
  },
  'plab/rebal': {
    q: 'Which exact orders get me to my target weights?',
    steps: [['in', 'Choose where to start from and any amount to add.'], ['tbl', 'Read the orders: shares to buy and sell.'], ['out', 'Check the charges and the cash left over.']],
  },
  'plab/sip': {
    q: 'What would a monthly SIP in this portfolio have grown to?',
    steps: [['in', 'Enter the monthly amount and any yearly step-up.'], ['out', 'Read the value, the gain and the XIRR.'], [null, 'Compare with the same SIP in the NIFTY 50.']],
    read: 'XIRR is the yearly return that accounts for each payment\'s date.',
  },
  'plab/goal': {
    q: 'Will I reach my target amount?',
    steps: [['in', 'Enter what you invest now, the monthly SIP, the years and the target.'], ['out', 'Read the chance of reaching the target.'], [null, 'The last figure says what SIP gives an 80% chance.']],
  },
  'plab/report': {
    q: 'Can I get all of this as one document?',
    steps: [['go', 'Press "Download PDF report" for the full report, or the plain-language report for simpler words.'], [null, 'Use the share link to open the same portfolio elsewhere.'], [null, 'Daily values can be downloaded as CSV.']],
  },
  'paper/trade': {
    q: 'Can I practise trading without real money?',
    steps: [['in', 'Pick India (Rs 10 lakh) or US ($10,000).'], [null, 'In the order ticket, type a symbol and a quantity, and choose Buy or Sell.'], ['go', 'Press the order button. It fills at the next delayed price, with real charges.']],
    read: 'No real money changes hands. Realistic fills wait for the next price after your order, so you cannot trade on a price you have already seen.',
  },
  'paper/history': {
    q: 'How is my practice account doing?',
    steps: [['out', 'Read the return since the start against the market.'], ['tbl', 'Every fill is listed with its charges.'], [null, 'The last part estimates the capital gains tax if the trades were real.']],
  },
  'paper/rules': {
    q: 'How do fills and charges work in paper trading?',
    steps: [[null, 'Read how orders are filled.'], [null, 'Read the charges, which match Indian and US brokers.'], [null, 'Reset the account here if you want to start again.']],
  },
  'me/watch': {
    q: 'How are the stocks I follow doing?',
    steps: [['in', 'Type a stock or index and press Add.'], ['tbl', 'Read the price, the move and the 1-year return.'], [null, 'Click a row to open its quote.']],
  },
  'me/alerts': {
    q: 'Can FinZoid tell me when a price is reached?',
    steps: [['in', 'Type a symbol and a price or a % move.'], ['go', 'Press Add alert.'], [null, 'Alerts are checked each time you open FinZoid and when new prices arrive.']],
  },
  'me/settings': {
    q: 'How do I back up or clear my data?',
    steps: [[null, 'Export your settings to a file, or import one.'], [null, 'Recently viewed pages are listed here.'], [null, 'Clear everything or sign out at the bottom.']],
  },
  'plan/planner': {
    q: 'What mix of shares, bonds and gold suits me?',
    steps: [['in', 'Answer the questions about your age, goal and how much fall you can sit through.'], ['out', 'Read your risk score and profile.'], [null, 'See how that profile would have done since 2015.']],
    read: 'The five profiles are model mixes tested on real Indian data. They are a starting point to discuss with an adviser, not advice.',
  },
  'plan/loans': {
    q: 'What will my loan EMI be, and how much does prepaying save?',
    steps: [['in', 'Enter the loan amount, interest rate and tenure.'], ['out', 'Read the EMI and the total interest.'], [null, 'Add an extra monthly payment, a one-time prepayment or a rate change to see the saving.']],
    read: 'EMI is the fixed monthly payment. Early EMIs are mostly interest, so early prepayments save the most.',
  },
  'plan/bonds': {
    q: 'What is this bond worth, and how does it react to rates?',
    steps: [['in', 'Enter the face value, coupon, years and yield.'], ['out', 'Read the price, duration and convexity.'], [null, 'Scroll for the yield curve and immunisation tools.']],
    read: 'Modified duration of 5 means the price falls about 5% if yields rise by 1 percentage point.',
  },

  'options/oi': {
    q: 'Where are option traders building positions, and what range does the market expect?',
    steps: [['in', 'Choose an index or stock, an expiry and a day.'], ['out', 'Read the put-call ratio, max pain, the largest open interest and the expected move.'], ['tbl', 'See which strikes gained or lost most contracts, and what that usually means.']],
    read: 'The price of the at-the-money straddle is roughly the move the market expects by expiry. The last panel tests whether max pain has really predicted expiry closes.',
  },
  'plan/retire': {
    q: 'Am I saving enough to retire, and how likely is the money to last?',
    steps: [['in', 'Enter your age, spending, savings, SIP and how your money is invested.'], ['out', 'Read the corpus you need, the corpus you are on course for and the chance it lasts.'], ['go', 'Change the SIP or the retirement age and watch the chance move.']],
    read: 'The chance comes from 2,000 simulated market paths. A chance near 90% or above leaves room for bad luck; below 60% the plan depends on good years.',
  },
  'plab/div': {
    q: 'How much do my holdings pay in dividends, and when is the next one?',
    steps: [['out', 'Read the dividends of the last 12 months and the yield.'], ['tbl', 'See each holding\'s dividend, yield and ex-dates.'], ['go', 'Check the ex-dates coming up.']],
    read: 'Yield is the last 12 months of dividends divided by today\'s price. Yield on cost divides by what you paid.',
  },
  'plan/rentbuy': {
    q: 'Should I buy a home or rent and invest the difference?',
    steps: [['in', 'Enter the price, loan, rent and the growth rates you expect.'], ['out', 'Read who ends richer and when buying draws level.'], ['tbl', 'See how the answer changes with other home price rises and returns.']],
    read: 'Both people spend the same money each month; the one who spends less on housing invests the gap. Wealth is counted after selling costs.',
  },
  'plan/small': {
    q: 'How much will PPF, SSY, NSC or a post office scheme give me, and is it better than an FD?',
    steps: [['in', 'Pick a scheme, the amount and your tax slab.'], ['out', 'Read the maturity value and how it compares with a bank FD after tax.'], ['tbl', 'Compare every scheme\'s rate, term, limit and tax.']],
    read: 'PPF and SSY are tax-free, so they are compared with an FD after the FD\'s tax. The rate is held at today\'s level for the whole term.',
  },
  'plan/charges': {
    q: 'What does a trade really cost, and how many shares should I buy?',
    steps: [['in', 'Pick what you trade and your broker\'s plan, then the quantity and prices.'], ['out', 'Read every charge, the profit after charges and the breakeven price.'], ['go', 'Below, enter your capital, the share you are willing to lose, the entry and the stop to get the size.']],
    read: 'Breakeven is the sell price at which the profit exactly pays the charges. The size is the largest quantity whose loss at the stop, charges included, stays inside your risk budget.',
  },
  'plan/goals': {
    q: 'How much should I invest each month for each of my goals?',
    steps: [['in', 'List your goals with their cost today, how far away they are and how fast their cost rises.'], ['out', 'Read the total SIP at the expected return and for a 90% chance.'], ['tbl', 'See the SIP and the chance for each goal.']],
    read: 'The 90% SIP reached the goal in 9 of 10 simulated market paths. The gap between it and the expected-return SIP is the price of planning for bad luck.',
  },
  'plan/swp': {
    q: 'How much can I withdraw every month, and how much tax will I pay?',
    steps: [['in', 'Enter the amount, the monthly withdrawal, the yearly increase and the fund type.'], ['out', 'Read the chance it lasts, the tax, and the withdrawal with a 90% chance.'], ['tbl', 'Compare with taking the same money from a fixed deposit.']],
    read: 'Only the gain in each withdrawal is taxed, so a fund usually pays far less tax in the early years than a fixed deposit, whose interest is taxed every year.',
  },
  'tax/income': {
    q: 'Which tax regime gives me less tax this year?',
    steps: [['in', 'Enter your salary, other income, gains on shares and, for the old regime, your deductions.'], ['out', 'Read the tax in both regimes and which one is lower.'], ['tbl', 'Check the line-by-line working.']],
    read: 'The break-even figure is how much more in old-regime deductions you would need for the old regime to win.',
  },
  'tax/gains': {
    q: 'How much capital gains tax do I owe on the shares I sold?',
    steps: [['go', 'Choose your broker\'s tradebook files (CSV), or try the sample.'], ['out', 'Pick the financial year and read the short-term and long-term gains and the tax.'], ['tbl', 'Check every sale, and download the long-term sales in the ITR layout.']],
    read: 'Held 12 months or less is short term (20%); longer is long term (12.5% above Rs 1.25 lakh a year). Same-day trades are intraday business income.',
  },
  'tax/harvest': {
    q: 'Can I legally lower this year\'s tax on my shares?',
    steps: [['go', 'Add your tradebook files, or try the sample.'], ['tbl', 'See which losses would lower this year\'s tax, and by how much.'], [null, 'See how much long-term gain you can still book free of tax.']],
    read: 'Booking a loss or a tax-free gain and buying back the next trading day keeps your holding and changes only your tax.',
  },

  // Research and models ----------------------------------------------------------
  'algo/lab': {
    q: 'Would this trading rule have beaten simply holding the NIFTY 50?',
    steps: [['in', 'Pick a strategy and move its settings.'], ['out', 'Read the return, Sharpe ratio and worst fall against the NIFTY 50 ETF.'], [null, 'Check the out-of-sample years and press "Test every setting" to see whether the result is luck.']],
    read: 'Out of sample means years the rule was not tuned on. A rule that only works at one exact setting, or only before the split year, was probably fitted to noise.',
  },
  'algo/compare': {
    q: 'Which trading strategies held up best, and which are just luck?',
    steps: [['in', 'Set the costs, years and risk filters for all strategies.'], ['tbl', 'Sort the table by Sharpe ratio, worst fall or costs.'], [null, 'Tick strategies at the bottom to combine them.']],
    read: 'The deflated Sharpe ratio lowers the score of the best strategy because many were tried; a value above 95% is hard to get by luck.',
  },
  'algo/results': {
    q: 'Would the trading system have made money in the past?',
    steps: [['out', 'Read the return a year, Sharpe ratio and worst fall.'], [null, 'Compare all strategies in the chart and the table.'], [null, 'The calendar years show good and bad years.']],
    read: 'Walk-forward means the model was trained only on data before each test period, as it would have been in real time.',
  },
  'algo/live': {
    q: 'How is the trading system doing now, day by day?',
    steps: [['out', 'Read both paper books against the NIFTY 50.'], ['tbl', 'See the positions and closed trades.'], [null, 'Open positions are shown with a 5-day delay.']],
  },
  'algo/model': {
    q: 'Does the model really pick better stocks?',
    steps: [['out', 'Read its out-of-sample skill in each half-year.'], [null, 'See which inputs it uses.'], [null, 'The folds show each training and test period.']],
    read: 'Rank IC is the correlation between the model\'s ranking and the next returns. Small positive values, about 0.02, are normal for real stock models.',
  },
  'algo/how': {
    q: 'How does the trading system work?',
    steps: [[null, 'Read the steps from data to orders.'], [null, 'Read the risk rules.'], [null, 'Read the known limits.']],
  },
  'vol/rough': {
    q: 'Is Indian market volatility rough, or is the measurement noisy?',
    steps: [['in', 'Choose the index, the measure and the years.'], ['out', 'Compare the naive and the noise-corrected H.'], [null, 'Move the noise slider to see how the estimate changes.']],
    read: 'H, the Hurst exponent, measures how rough volatility is: 0.5 is a random walk, and values near 0.1 are very rough.',
  },
  'vol/sim': {
    q: 'Can the true roughness be recovered from noisy data?',
    steps: [['in', 'Set the true H, the noise and the number of days.'], ['go', 'Press "New random path" or run 200 simulations.'], ['out', 'Compare the naive and corrected estimates with the true H.']],
  },
  'vol/memory': {
    q: 'How long does volatility remember a shock?',
    steps: [['in', 'Pick a project estimate or set your own.'], ['out', 'Read the half-life for own-session and overnight news.'], [null, 'The chart shows how fast each shock fades.']],
  },
  'vol/race': {
    q: 'Which volatility forecast works best on Indian data?',
    steps: [['in', 'Choose the index, horizon, target and benchmark.'], ['out', 'Read the lowest loss and the gain of the best model.'], ['tbl', 'The full table has every model.']],
    read: 'QLIKE is a loss score for volatility forecasts: lower is better.',
  },
  'vol/surface': {
    q: 'What does the NSE option surface look like on any day?',
    steps: [['in', 'Choose the underlying, the view and a date.'], ['out', 'Read the smile for each expiry.'], [null, 'Compare the rough Heston fit with the classic Heston one.']],
  },
  'vol/target': {
    q: 'Does scaling exposure by volatility improve returns?',
    steps: [['in', 'Choose the index, the forecast and the target volatility.'], ['out', 'Compare the strategy with holding the index.'], [null, 'Change costs and leverage to test the idea.']],
  },
  'vol/events': {
    q: 'How do RBI days, budgets and gaps move volatility?',
    steps: [['in', 'Choose the index.'], ['out', 'Read the first 15 minutes on event days.'], [null, 'Read the day effects in the model.']],
  },
  'credit/book': {
    q: 'What is the risk of this sample loan book?',
    steps: [['out', 'Read the exposure, expected loss and capital.'], ['in', 'Filter by sector or grade.'], ['tbl', 'Read each loan in the table.']],
    read: 'The loan book is made up, but the companies, prices and balance sheets are real. Expected loss = PD × LGD × exposure.',
  },
  'credit/merton': {
    q: 'How likely is a company to default, from its share price?',
    steps: [['in', 'Load a real company or enter your own numbers.'], ['out', 'Read the distance to default and the PD.'], [null, 'The map shows how leverage and volatility change the PD.']],
    read: 'Distance to default is how many standard deviations the company\'s assets are above its debt. The lower it is, the higher the PD.',
  },
  'credit/firm': {
    q: 'Did the model warn before real defaults?',
    steps: [['in', 'Pick a company.'], ['out', 'Read its PD over time and the months of warning.'], [null, 'The last chart shows the warning for all 13 defaulters.']],
  },
  'credit/validation': {
    q: 'How well does the default model separate good and bad companies?',
    steps: [['out', 'Read the AUC and the median warning.'], [null, 'Check the calibration by grade.'], [null, 'The 2018 book shows a test looking forward.']],
    read: 'AUC of 0.5 is a coin toss and 1 is perfect. 0.89 among indebted companies is the number to trust.',
  },
  'credit/loss': {
    q: 'How bad could a year of credit losses get?',
    steps: [['in', 'Set the correlations, LGD and PD multiplier.'], ['go', 'Choose the number of simulations.'], ['out', 'Read the expected loss, VaR 99.9% and capital.']],
  },
  'credit/stress': {
    q: 'What would a downturn do to the loan book?',
    steps: [['in', 'Pick a scenario or build a custom one.'], ['out', 'Read the expected loss against the baseline.'], ['tbl', 'See the loans that move most.']],
  },
  'credit/ecl': {
    q: 'How do RBI\'s 2027 expected credit loss rules change provisions?',
    steps: [['in', 'Set the Stage 2 rule and the economy weights.'], ['out', 'Compare the old and new provisions.'], [null, 'Check which rule catches defaults earliest.']],
  },
  'credit/cp': {
    q: 'How much credit risk is in a long currency forward?',
    steps: [['in', 'Set the USD/INR volatility, the link to the client and its PD.'], ['out', 'Read the exposure and the CVA.'], [null, 'See how wrong-way risk raises the CVA.']],
    read: 'CVA is the price of the chance the client defaults while owing money. Wrong-way risk means the client gets weaker just when it owes more.',
  },
  'climate/rank': {
    q: 'Which listed companies emit the most for their size?',
    steps: [['in', 'Choose a group and a sector.'], ['out', 'Compare sectors, then the largest emitters.'], ['tbl', 'Sort the table and open any company\'s filing.']],
    read: 'Intensity is Scope 1 + 2 emissions in tonnes per Rs crore of revenue, from the company\'s own SEBI BRSR filing. Compare companies within one sector.',
  },
  'climate/carbon': {
    q: 'What would a carbon price do to company profits?',
    steps: [['in', 'Set a carbon price in rupees per tonne.'], ['out', 'Read how many companies would lose more than 10% or 25% of operating profit.'], [null, 'Pick one company to see its cost at every price.']],
    read: 'Cost = tonnes × price. Margins come from Yahoo Finance, so profit figures are approximate. This is a test, not advice.',
  },
  'climate/how': {
    q: 'Where do the emission numbers come from?',
    steps: [[null, 'Read how the filings are collected.'], [null, 'Read the unit checks.'], [null, 'Read what the flags mean.']],
  },
  'risk/var': {
    q: 'How often would each VaR method have been wrong?',
    steps: [['in', 'Pick a series, a method and a VaR level.'], ['out', 'Read the breach rate and the test results.'], [null, 'The chart marks each day the loss beat the VaR.']],
    read: 'At 99%, about 1 day in 100 should breach. Kupiec p-value below 0.05 means the breach count is too far from that.',
  },
  'risk/corr': {
    q: 'Do assets move together more in a crisis?',
    steps: [['in', 'Pick the years and the market mood: all days, calm or stressed.'], ['out', 'Compare the correlation matrix in calm and stress.'], [null, 'Check a rolling pair below.']],
  },
  'risk/stress': {
    q: 'What would a shock to each market do to a portfolio?',
    steps: [['in', 'Set the weights of each index and the value.'], ['out', 'Read the VaR and the worst replay.'], [null, 'See which asset brings most of the risk.']],
  },
  'corp/engine': {
    q: 'What is this company worth, and what does its price assume?',
    steps: [['in', 'Pick a preset or enter revenue, growth, margins and the cost of capital.'], ['out', 'Read the value per share and the upside.'], [null, 'Use the tabs for reverse DCF, sensitivity and Monte Carlo.']],
    read: 'A DCF values a company as its future free cash flow, discounted to today. The terminal value share shows how much rests on years after the forecast.',
  },
  'corp/advanced': {
    q: 'What do other valuation methods say?',
    steps: [['in', 'Enter the inputs.'], ['out', 'Compare the four values in the football field.'], [null, 'Read the notes on each method.']],
  },
  'corp/ma': {
    q: 'Does this merger raise earnings, and is it worth the price?',
    steps: [['in', 'Enter the buyer, the target and the offer.'], ['out', 'Read the EPS change and the deal NPV.'], [null, 'The grid shows accretion for each premium and synergy.']],
    read: 'EPS accretion is not the same as value: a deal can raise EPS and still cost more than it is worth.',
  },
  'corp/capex': {
    q: 'Is this project worth finishing, and what is flexibility worth?',
    steps: [['in', 'Enter the spending, profit and discount rate.'], ['out', 'Read the NPV, IRR and payback.'], [null, 'Scroll for the value of the options to expand, abandon or wait.']],
  },
  'corp/cases': {
    q: 'What did the two company case studies find?',
    steps: [[null, 'Read the Sun Pharma and Organon value test.'], [null, 'Read the Deepak Nitrite price test.'], [null, 'Each chart is from the project files.']],
  },
  'invest/optimizer': {
    q: 'Do portfolio optimisers work out of sample?',
    steps: [['in', 'Set the split date, the largest weight and the return estimate.'], ['out', 'Compare out-of-sample results with an equal-weight portfolio.'], [null, 'Add a Black–Litterman view to tilt the weights.']],
  },
  'invest/regime': {
    q: 'Is the market in a calm or a stressed phase?',
    steps: [['out', 'Read the regime and the signals behind it.'], [null, 'Check momentum and trend by series.'], [null, 'The charts show India VIX and the 200-day average.']],
  },

  // Data and more ---------------------------------------------------------------
  'data/builder': {
    q: 'How do I download clean price data?',
    steps: [['in', 'Tick the series you want.'], [null, 'Choose the dates, frequency and layout.'], ['go', 'Press Download CSV or JSON.']],
  },
  'data/stats': {
    q: 'What are the return and risk statistics of these series?',
    steps: [['in', 'Tick the series.'], [null, 'Choose the dates and frequency.'], ['tbl', 'Read the table and the correlation matrix.']],
  },
  'data/vol': {
    q: 'How volatile is this series by each model?',
    steps: [['in', 'Pick one series and the dates.'], ['out', 'Compare the volatility models.'], [null, 'Check roughness and the return distribution below.']],
  },
  'data/fo': {
    q: 'What do futures and the option chain look like?',
    steps: [['in', 'Pick the underlying and the day.'], ['out', 'Read the basis and open interest.'], ['tbl', 'Read the option chain for an expiry.']],
  },
  'data/market': {
    q: 'How did every listed security do on the last day?',
    steps: [['out', 'Read the advances and declines.'], ['in', 'Filter by symbol, series or turnover.'], ['tbl', 'Download the full table.']],
  },
  'data/mf': {
    q: 'How do these mutual funds compare?',
    steps: [['in', 'Pick up to 8 funds.'], ['out', 'Compare the growth of Rs 10,000.'], [null, 'Check rolling returns and risk.']],
  },
  'data/capm': {
    q: 'What is this stock\'s beta and alpha?',
    steps: [['in', 'Pick the stock, the market and the period.'], ['out', 'Read the beta, alpha and R².'], [null, 'The rolling beta shows how it changed.']],
    read: 'Beta is how much the stock moved for each 1% of the market. R² is the share of its moves the market explains.',
  },
  'data/api': {
    q: 'How do I use FinZoid data in Python, Excel or R?',
    steps: [[null, 'Install the Python library with the line shown.'], [null, 'Or copy a file address into pandas, Excel or R.'], [null, 'The examples are ready to run.']],
  },
  'data/guide': {
    q: 'Which formulas and sources are behind the numbers?',
    steps: [[null, 'Read the formulas.'], [null, 'Read the sources and how the data was cleaned.'], [null, 'The last table lists every series.']],
  },
  'about/about': { q: 'What is FinZoid, and who made it?', steps: [[null, 'Read what FinZoid is.'], [null, 'Read where the data comes from.'], [null, 'Read the known limits.']] },
  'about/research': { q: 'What did the research projects find?', steps: [[null, 'Read the key findings.'], [null, 'Open a research tool from its card.'], [null, 'Labels show which numbers are fixed project results.']] },
  'about/new': { q: 'What changed recently?', steps: [[null, 'Read the newest changes at the top.']] },
  'about/glossary': { q: 'What does this term mean?', steps: [['in', 'Type a term in the box.'], [null, 'Read the plain definition.']] },
  profile: { q: 'How do I change my name, picture or sign out?', steps: [['in', 'Type a name, a nickname and a few words about you.'], [null, 'Pick a picture, or keep your Google one.'], ['go', 'Press Save. Sign out is at the bottom.']] },
  tools: { q: 'Which tool answers my question?', steps: [['in', 'Type what you want to do, or pick a group.'], [null, 'Each card says what you give it and what you get back.'], [null, 'Click a card to open the tool.']] },
};

// The guide for a page and tab, falling back to the page alone.
export function guideFor(page, tab) {
  return GUIDES[`${page}/${tab}`] || GUIDES[page] || null;
}
