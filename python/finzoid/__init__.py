"""FinZoid by Sumukha: Indian and US market data, portfolio analytics and paper trading in Python.

    import finzoid as fz
    fz.prices("RELIANCE").tail()
    fz.Portfolio({"HDFCBANK": 50, "TCS": 10, "GOLDBEES": 400}).stats()
    acct = fz.PaperAccount("in"); acct.buy("INFY", 10); acct.update()

Made by Sumukha K Nayak. Data: NSE, Yahoo Finance, AMFI. Not investment advice.
"""
from .data import Client, client
from .portfolio import Portfolio, stats
from .paper import PaperAccount, charges

__version__ = "0.1.0"
__all__ = ["Client", "Portfolio", "PaperAccount", "stats", "charges", "prices", "close", "returns", "quote", "quotes", "intraday",
           "universe", "funds", "us_stocks", "iv", "credit_watch", "liquidity", "fundamentals", "technicals", "news", "model_scores", "get"]


def _fwd(name):
    def f(*a, **k):
        return getattr(client(), name)(*a, **k)
    f.__name__ = name
    f.__doc__ = getattr(Client, name).__doc__
    return f


for _n in ["get", "prices", "close", "returns", "quote", "quotes", "intraday", "universe", "funds", "us_stocks", "iv", "credit_watch",
           "liquidity", "fundamentals", "technicals", "news", "model_scores", "calendar"]:
    globals()[_n] = _fwd(_n)
del _n
