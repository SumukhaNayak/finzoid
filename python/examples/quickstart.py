"""FinZoid in Python: a five-minute tour. Run: python quickstart.py"""
import finzoid as fz

# 1. Prices
df = fz.prices("RELIANCE", start="2025-01-01")          # open, high, low, close, adj_close, volume
print(df.tail())
print("NIFTY 50 delayed quote:", fz.quote("NIFTY50"))

# 2. Your portfolio, entered as quantities (shares or fund units)
P = fz.Portfolio({"HDFCBANK": 50, "TCS": 10, "GOLDBEES": 400, "MF:118632": 500, "US:AAPL": 2})
print(f"Value Rs {P.value:,.0f}")
print(P.table().round(3))
s = P.stats()
print(f"CAGR {s['cagr']:.1%}  vol {s['vol']:.1%}  Sharpe {s['sharpe']:.2f}  worst fall {s['mdd']:.1%}  beta {s['beta']:.2f}")
v = P.var(0.99)
print(f"1-day 99% VaR: {v['hist_var']:.2%} = Rs {v['hist_var_rs']:,.0f}")

# 3. Paper trading with virtual money (saved in finzoid_paper_in.json next to this script)
acct = fz.PaperAccount("in")
acct.buy("INFY", 10)                      # fills at the next price published after now
acct.buy("ITC", 50, limit=400)            # fills only at Rs 400 or lower
fills = acct.update()                     # run again later (or every few minutes) to fill pending orders
print(fills)
print(acct)
print(acct.positions())

# 4. Signals the website computes
print(fz.iv().sort_values("iv_rank", ascending=False).head())      # option IV rank
print(fz.credit_watch().sort_values("pd_1y", ascending=False).head()[["ticker", "name", "pd_1y"]])
print(fz.news()[["time", "title", "finbert"]].head())
