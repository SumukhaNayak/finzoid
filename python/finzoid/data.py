"""Read FinZoid market data: daily prices, delayed intraday quotes, option IVs, credit, liquidity, news and more.

All data comes from the public FinZoid data files (refreshed every weekday evening; quotes every 10 minutes in
market hours). Prices come from NSE and Yahoo Finance; mutual fund NAVs from AMFI. Cite them and FinZoid.
"""
from __future__ import annotations

import time
from datetime import datetime, timezone

import pandas as pd
import requests

BASE = "https://sumukhanayak.github.io/finzoid/data/"
LIVE = "https://raw.githubusercontent.com/SumukhaNayak/finzoid/live/quotes.json"
UA = {"User-Agent": "finzoid-python"}


class Client:
    """Fetches and caches FinZoid data files. Files are cached for `ttl` seconds (quotes for 60 seconds)."""

    def __init__(self, base: str = BASE, live_url: str = LIVE, timeout: int = 30, ttl: int = 900):
        self.base = base if base.endswith("/") else base + "/"
        self.live_url = live_url
        self.timeout = timeout
        self.ttl = ttl
        self._cache: dict[str, tuple[float, object]] = {}
        self._s = requests.Session()
        self._s.headers.update(UA)

    # ------------------------------------------------------------ raw files
    def get(self, path: str):
        """Any data file as parsed JSON, e.g. get('insights/flows.json'). The list of files is in the Data Portal → API tab."""
        url = path if path.startswith("http") else self.base + path.lstrip("/")
        ttl = 60 if url == self.live_url else self.ttl
        hit = self._cache.get(url)
        if hit and time.time() - hit[0] < ttl:
            return hit[1]
        r = self._s.get(url, timeout=self.timeout)
        r.raise_for_status()
        data = r.json()
        self._cache[url] = (time.time(), data)
        return data

    def calendar(self) -> list[str]:
        """NSE trading days (YYYY-MM-DD) covered by the price files."""
        return self.get("portal/cal.json")

    def us_calendar(self) -> list[str]:
        return self.get("us/cal.json")

    # ------------------------------------------------------------ lists
    def universe(self) -> pd.DataFrame:
        """Every Indian series: indices, NIFTY 500 companies, ETFs, gold and USD/INR."""
        df = pd.DataFrame(self.get("portal/universe.json")["series"])
        return df.rename(columns={"t": "ticker", "n": "name", "g": "group", "s": "sector", "from": "first", "to": "last", "miss": "missing_days"})

    def us_stocks(self) -> pd.DataFrame:
        """The US large caps and ETFs: last close, previous close and close a year ago (in dollars)."""
        d = self.get("us/index.json")
        df = pd.DataFrame(d["rows"]).rename(columns={"t": "ticker", "n": "name", "s": "sector", "c": "close", "p": "prev_close", "y": "close_1y_ago"})
        df["date"] = d["date"]
        return df

    def funds(self) -> pd.DataFrame:
        """Mutual funds with NAV history (direct growth plans). Use prices('MF:<code>') for the NAVs."""
        return pd.DataFrame(self.get("insights/mf/index.json")["funds"]).rename(columns={"cat": "category", "house": "fund_house", "from": "first", "to": "last"})

    # ------------------------------------------------------------ prices
    def prices(self, ticker: str, start: str | None = None, end: str | None = None) -> pd.DataFrame:
        """Daily prices for one series, indexed by date.

        'RELIANCE', 'NIFTY50', 'GOLDBEES', 'USDINR'  -> open, high, low, close, adj_close, volume (rupees)
        'US:AAPL'                                    -> close, adj_close (dollars, from 2022)
        'MF:118632'                                  -> nav (rupees)
        """
        t = ticker.strip()
        if t.upper().startswith("US:"):
            sym = t[3:].upper()
            px = self.get(f"us/px/{sym}.json")
            cal = self.us_calendar()
            df = pd.DataFrame({"close": px["c"], "adj_close": px["a"]}, index=pd.to_datetime(cal[: len(px["c"])]))
        elif t.upper().startswith("MF:"):
            px = self.get(f"insights/mf/{t[3:]}.json")
            df = pd.DataFrame({"nav": px["nav"]}, index=pd.to_datetime(px["d"]))
        else:
            sym = t.upper()
            px = self.get(f"portal/px/{sym}.json")
            cal = self.calendar()
            n = len(px["c"])
            cols = {"open": px.get("o"), "high": px.get("h"), "low": px.get("l"), "close": px["c"], "adj_close": px.get("a") or px["c"], "volume": px.get("v")}
            df = pd.DataFrame({k: v for k, v in cols.items() if v is not None}, index=pd.to_datetime(cal[px["s"]: px["s"] + n]))
        df.index.name = "date"
        df = df.dropna(how="all")
        if start:
            df = df[df.index >= pd.Timestamp(start)]
        if end:
            df = df[df.index <= pd.Timestamp(end)]
        return df

    def close(self, tickers, start: str | None = None, end: str | None = None, rupees: bool = True) -> pd.DataFrame:
        """Adjusted closes (NAV for funds) of several series side by side on NSE trading days.

        With rupees=True, US prices are converted with each day's USD/INR rate, as in Portfolio Lab.
        Funds miss some days on holidays: their last NAV is carried for up to 3 days.
        """
        if isinstance(tickers, str):
            tickers = [tickers]
        cal = pd.to_datetime(self.calendar())
        cols = {}
        fx = None
        for t in tickers:
            df = self.prices(t)
            s = df["nav"] if "nav" in df else df["adj_close"]
            if t.upper().startswith("US:") and rupees:
                if fx is None:
                    fx = self.prices("USDINR")["adj_close"]
                s = s * fx.reindex(s.index, method="ffill")
                s = s.dropna()
            cols[t] = s.reindex(cal.union(s.index)).ffill(limit=3).reindex(cal)
        out = pd.DataFrame(cols, index=cal)
        out.index.name = "date"
        if start:
            out = out[out.index >= pd.Timestamp(start)]
        if end:
            out = out[out.index <= pd.Timestamp(end)]
        return out.dropna(how="all")

    def returns(self, tickers, start: str | None = None, end: str | None = None) -> pd.DataFrame:
        """Daily simple returns on the days all series have a price."""
        return self.close(tickers, start, end).dropna().pct_change().dropna()

    # ------------------------------------------------------------ delayed intraday quotes
    def _live(self):
        return self.get(self.live_url)

    def quotes(self, market: str = "in") -> pd.DataFrame:
        """Latest delayed quote for every symbol in a market ('in' or 'us'). Delayed by up to about 15 minutes."""
        q = self._live().get(market) or {}
        rows = []
        for t, r in (q.get("rows") or {}).items():
            if r.get("p") is None:
                continue
            ts = r["e0"] + 60 * r["m"][-1] + 300 if r.get("m") else None
            rows.append({"ticker": t, "price": r["p"], "prev_close": r.get("prev"), "open": r.get("o"), "high": r.get("h"), "low": r.get("l"),
                         "change": (r["p"] / r["prev"] - 1) if r.get("prev") else None,
                         "time": datetime.fromtimestamp(min(ts, time.time()), timezone.utc) if ts else None})
        df = pd.DataFrame(rows)
        df.attrs["date"] = q.get("date")
        return df

    def quote(self, ticker: str) -> dict | None:
        """Latest delayed quote for one symbol ('RELIANCE', 'NIFTY50', 'US:AAPL'), or None outside the covered list."""
        us = ticker.upper().startswith("US:")
        q = self._live().get("us" if us else "in") or {}
        t = ticker[3:].upper() if us else ticker.upper()
        r = (q.get("rows") or {}).get(t)
        if not r or r.get("p") is None:
            return None
        out = {"ticker": ticker, "date": q.get("date"), "price": r["p"], "prev_close": r.get("prev"), "open": r.get("o"), "high": r.get("h"), "low": r.get("l")}
        if r.get("m"):
            out["time"] = datetime.fromtimestamp(min(r["e0"] + 60 * r["m"][-1] + 300, time.time()), timezone.utc)
        return out

    def intraday(self, ticker: str) -> pd.Series:
        """5-minute prices of the latest session (NIFTY 100, indices, ETFs and the US list). Each price is at the end of its bar."""
        us = ticker.upper().startswith("US:")
        q = self._live().get("us" if us else "in") or {}
        r = (q.get("rows") or {}).get(ticker[3:].upper() if us else ticker.upper())
        if not r or not r.get("m"):
            return pd.Series(dtype=float, name=ticker)
        idx = pd.to_datetime([r["e0"] + 60 * m + 300 for m in r["m"]], unit="s", utc=True)
        return pd.Series(r["c"], index=idx, name=ticker)

    # ------------------------------------------------------------ analytics files
    def iv(self) -> pd.DataFrame:
        """Implied volatility for every F&O underlying: IV (%), IV rank and percentile, skew, 20-day realised vol, variance risk premium."""
        d = self.get("insights/iv_latest.json")
        df = pd.DataFrame.from_dict(d["rows"], orient="index")
        df.index.name = "ticker"
        df = df.rename(columns={"S": "spot", "rank": "iv_rank", "pct": "iv_percentile", "lo": "iv_low_1y", "hi": "iv_high_1y", "rv20": "realised_vol_20d", "vrp": "vol_risk_premium", "iv5": "iv_5d_ago", "term": "term_structure"})
        df.attrs["date"] = d["date"]
        return df

    def credit_watch(self) -> pd.DataFrame:
        """Daily Merton model distance to default and default probability (1 year) for large Indian borrowers."""
        d = self.get("insights/credit_watch.json")
        df = pd.DataFrame(d["rows"]).rename(columns={"s": "ticker", "n": "name", "sec": "sector", "grade0": "grade", "D": "debt_cr", "E": "equity_cr", "sE": "equity_vol",
                                                     "dd": "distance_to_default", "pd": "pd_1y", "pd1m": "pd_1m_ago", "pd6m": "pd_6m_ago", "ratio6m": "pd_change_6m_x"})
        df.attrs["date"] = d["date"]
        return df.drop(columns=["spark"], errors="ignore")

    def liquidity(self) -> pd.DataFrame:
        """Liquidity measures over the last 250 days: Amihud, Amivest, Roll and Corwin-Schultz spreads, Kyle lambda, zero-return days, score."""
        d = self.get("insights/liquidity.json")
        df = pd.DataFrame.from_dict(d["rows"], orient="index")
        df.index.name = "ticker"
        df = df.rename(columns={"adv": "avg_daily_value_cr", "medv": "median_daily_value_cr", "roll": "roll_spread", "cs": "corwin_schultz_spread", "ar": "abdi_ranaldo_spread", "kyle": "kyle_lambda", "gamma": "pastor_stambaugh_gamma", "g": "group"})
        df.attrs["date"] = d["date"]
        return df

    def fundamentals(self) -> pd.DataFrame:
        """Company ratios (Yahoo Finance): market cap (Rs crore), P/E, P/B, margins, growth, debt to equity, dividend yield."""
        df = pd.DataFrame.from_dict(self.get("insights/fund.json")["rows"], orient="index")
        df.index.name = "ticker"
        return df

    def technicals(self) -> pd.DataFrame:
        """Technical scan: returns over 1 month to 1 year, distance from moving averages, RSI, MACD and cross signals."""
        d = self.get("insights/ta_scan.json")
        df = pd.DataFrame(d["rows"]).rename(columns={"t": "ticker", "n": "name", "g": "group", "s": "sector", "d": "date", "c": "close", "ch1": "change_1d"})
        return df.drop(columns=[c for c in df.columns if isinstance(df[c].iloc[0], (list, dict))], errors="ignore") if len(df) else df

    def news(self) -> pd.DataFrame:
        """Market headlines with FinBERT sentiment (positive minus negative, -1 to 1) and a Loughran-McDonald word score."""
        d = self.get("news.json")
        df = pd.DataFrame(d["items"]).rename(columns={"s": "finbert", "lm": "lm_score", "cos": "companies", "sec": "sectors"})
        df["time"] = pd.to_datetime(df["time"], errors="coerce", utc=True)
        return df

    def model_scores(self) -> pd.DataFrame:
        """FinZoid's machine-learning ranking of NIFTY 100 stocks for the next 5 days, published with a 5-trading-day delay.

        score = model output, rank = percentile within the day (1 = best). Research output, not advice;
        its out-of-sample record is in get('insights/algo/scores.json').
        """
        d = self.get("insights/algo/scores.json")
        df = pd.DataFrame.from_dict(d["rows"], orient="index", columns=["score", "rank"])
        df.index.name = "ticker"
        df.attrs["asof"] = d["asof"]
        return df.sort_values("rank", ascending=False)


_default: Client | None = None


def client() -> Client:
    global _default
    if _default is None:
        _default = Client()
    return _default
