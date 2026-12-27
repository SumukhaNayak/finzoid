# finzoid (Python)

**FinZoid by Sumukha** in Python: Indian and US market data, portfolio analytics and paper trading, the same
data and rules as the FinZoid website. Made by Sumukha K Nayak.

```
pip install "git+https://github.com/SumukhaNayak/finzoid.git#subdirectory=python"
```

Needs Python 3.9 or newer. No key and no sign-up.

## Data

```python
import finzoid as fz

fz.prices("RELIANCE")            # daily open, high, low, close, adj_close, volume since 2015
fz.prices("US:AAPL")             # US stocks and ETFs (dollars, since 2022)
fz.prices("MF:118632")           # mutual fund NAV
fz.close(["TCS", "INFY", "US:SPY"], start="2024-01-01")   # adjusted closes side by side, US in rupees
fz.returns(["TCS", "INFY"])      # daily returns
fz.quote("NIFTY50")              # delayed quote (up to about 15 minutes)
fz.quotes("in")                  # every delayed quote, India or "us"
fz.intraday("RELIANCE")          # 5-minute prices of the latest session
fz.universe(); fz.funds(); fz.us_stocks()                # what is available
fz.iv()                          # implied volatility, IV rank, skew, variance risk premium per F&O stock
fz.credit_watch()                # Merton distance to default and 1-year default probability
fz.liquidity()                   # Amihud, Roll, Corwin-Schultz, Kyle lambda, liquidity score
fz.fundamentals()                # P/E, P/B, margins, growth, debt to equity
fz.technicals()                  # momentum, moving averages, RSI, MACD
fz.news()                        # headlines with FinBERT and Loughran-McDonald sentiment
fz.model_scores()                # FinZoid's ML ranking of NIFTY 100 (5-trading-day delay)
fz.get("insights/flows.json")    # any other data file
```

Indian tickers are NSE symbols (`HDFCBANK`), indices are `NIFTY50`, `BANKNIFTY` and others in `fz.universe()`,
US symbols start with `US:`, mutual funds with `MF:` and their AMFI code (`fz.funds()`).

## Portfolio

Enter what you hold as quantities. Weights come from quantity × last price, as on the website.

```python
P = fz.Portfolio({"HDFCBANK": 50, "TCS": 10, "GOLDBEES": 400, "MF:118632": 500}, window="3y")
P.value                 # rupees at the last close
P.stats()               # CAGR, volatility, Sharpe, Sortino, worst fall, beta, alpha and its t-stat, R², tracking error
P.var(0.99, 10)         # historical and normal VaR and expected shortfall, % and rupees
P.risk_contributions()  # share of money vs share of risk
P.table()               # each holding's own numbers
P.drawdown()            # fall from the last peak, by day
```

## Paper trading

```python
acct = fz.PaperAccount("in")     # Rs 10 lakh of virtual money ("us": $10,000), saved in finzoid_paper_in.json
acct.buy("INFY", 10)             # market order
acct.buy("ITC", 50, limit=400)   # limit order
acct.sell("INFY", 5, stop=1000)  # stop order
acct.update()                    # fills pending orders; call it whenever you like
acct.positions(); acct.summary(); acct.fills(); acct.orders(); acct.rejected()
acct.cancel(order_id); acct.reset()
```

Rules, the same as the website's Paper Trading:

- An order fills only at a price published after it was placed: first the delayed 5-minute prices of the
  session (NIFTY 100, indices, ETFs and the US list), then the closes of later trading days. Nobody can trade
  at a price they already know.
- Unfilled orders expire after 30 trading days. No short selling and no borrowing.
- Indian delivery charges (STT, stamp duty, exchange and SEBI fees, GST, DP charge) and US SEC and FINRA fees
  are deducted. Brokerage is zero.

A strategy can run on a schedule (Windows Task Scheduler, cron, or a free GitHub Actions job): read data with
`fz.prices`, decide, place orders, call `update()`.

## Fair use

Data is refreshed every weekday evening and quotes every 10 minutes in market hours, so there is no need to
ask more often. Cite NSE, Yahoo Finance or AMFI and FinZoid when you publish anything made with it.
Everything here is for learning. It is not investment advice, and past results do not predict future ones.

MIT licence.
