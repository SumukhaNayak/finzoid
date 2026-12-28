"""Delayed intraday prices for FinZoid.

Saves the latest session's 5-minute prices for the Indian series (NIFTY 100, indices, gold, USD/INR) and the
46 US symbols, the previous official close, and the Algo Trader books marked at these prices (values only,
never positions). Yahoo Finance quotes are delayed, by up to about 15 minutes for NSE.

Writes public/data/live/quotes.json, or the path in the LIVE_OUT environment variable.
Symbol lists come from the local data, or from the published site when the local copy is missing.
"""
import json
import math
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from collections import Counter

import pandas as pd
import requests
import yfinance as yf

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
OUT = Path(os.environ.get("LIVE_OUT", DATA / "live" / "quotes.json"))
SITE = "https://sumukhanayak.github.io/finzoid/data/"
IST = ZoneInfo("Asia/Kolkata")
NY = ZoneInfo("America/New_York")
YAHOO = {"NIFTY50": "^NSEI", "BANKNIFTY": "^NSEBANK", "NIFTYIT": "^CNXIT", "NIFTY500": "^CRSLDX", "SENSEX": "^BSESN",
         "INDIAVIX": "^INDIAVIX", "GOLDBEES": "GOLDBEES.NS", "USDINR": "INR=X"}
FX = {"USDINR"}
UA = {"User-Agent": "Mozilla/5.0 (FinZoid data job)"}


def jload(rel):
    p = DATA / rel
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    r = requests.get(SITE + rel, headers=UA, timeout=30)
    r.raise_for_status()
    return r.json()


def num(x, d=2):
    return None if x is None or not math.isfinite(float(x)) else round(float(x), d)


def daily_closes(tickers, tz):
    """Daily closes of the last 10 days. They change only once a day, so the price job (which runs every 5 minutes)
    keeps them in a small file for the rest of the day instead of asking Yahoo again each time."""
    base = Path(os.environ.get("LIVE_DAILY_CACHE", ROOT / ".cache-nse" / "live_daily.pkl"))
    cache = base.with_name(base.stem + "_" + str(tz).replace("/", "_") + base.suffix)  # one file per market
    key = (datetime.now(timezone.utc).strftime("%Y-%m-%d"), str(tz), tuple(tickers))
    try:
        import pickle
        if cache.exists():
            k, df = pickle.loads(cache.read_bytes())
            if k == key:
                return df
    except Exception:
        pass
    df = yf.download(tickers, period="10d", interval="1d", group_by="ticker", auto_adjust=False, progress=False, threads=True)
    try:
        import pickle
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_bytes(pickle.dumps((key, df)))
    except Exception:
        pass
    return df


def session(tickers, names, tz):
    """Latest session's 5-minute closes, plus the official previous close from daily data."""
    intra = yf.download(tickers, period="5d", interval="5m", group_by="ticker", auto_adjust=False, progress=False, threads=True, prepost=False)
    daily = daily_closes(tickers, tz)
    rows = {}
    for t, y in zip(names, tickers):
        try:
            s = intra[y]["Close"].dropna() if len(tickers) > 1 else intra["Close"].dropna()
            v = intra[y]["Volume"] if len(tickers) > 1 else intra["Volume"]
            dd = daily[y]["Close"].dropna() if len(tickers) > 1 else daily["Close"].dropna()
        except KeyError:
            continue
        if s.empty or dd.empty:
            continue
        loc = s.index.tz_convert(tz)
        day = loc[-1].date()
        m = loc.date == day
        s, v, loc = s[m], v.reindex(s.index)[m], loc[m]
        dloc = dd.index.tz_localize(tz) if dd.index.tz is None else dd.index.tz_convert(tz)
        prev = dd[dloc.date < day]
        if prev.empty:
            continue
        e0 = int(s.index[0].timestamp())
        rows[t] = {
            "p": num(s.iloc[-1]), "prev": num(prev.iloc[-1]), "o": num(s.iloc[0]), "h": num(s.max()), "l": num(s.min()),
            "v": int(v.fillna(0).sum()) if v is not None else None,
            "e0": e0, "m": [int((int(x.timestamp()) - e0) / 60) for x in s.index], "c": [num(x) for x in s.values],
            # volume of each 5-minute bar, for buying and selling pressure during the day
            "vb": [int(x) if x == x else 0 for x in v.values] if v is not None else None,
        }
        rows[t]["_day"] = day
    # The session is the latest day most symbols traded. Currency rates trade on exchange holidays,
    # so they keep their own latest day but do not decide the session.
    days = [r["_day"] for t, r in rows.items() if t not in FX]
    if not days:
        return {"date": None, "asof": None, "rows": {}}
    cnt = Counter(days)
    last_day = max(d for d, k in cnt.items() if k >= 0.5 * len(days))
    for t in list(rows):
        if rows[t]["_day"] != last_day and t not in FX:
            del rows[t]
    asof = max(rows[t]["e0"] + 60 * rows[t]["m"][-1] for t in rows if t not in FX)
    for r in rows.values():
        r.pop("_day")
    return {"date": last_day.isoformat(), "asof": datetime.fromtimestamp(asof, timezone.utc).isoformat(timespec="minutes"), "rows": rows}


def algo_marks(q_in):
    """Algo Trader books marked at the delayed prices. Only totals are published, never holdings."""
    st_path = ROOT / ".cache-nse" / "algo_state.json"
    if not st_path.exists():
        return None
    st = json.loads(st_path.read_text(encoding="utf-8"))
    out = {"since": st.get("start"), "last_close": st.get("last")}
    for name, b in st.get("books", {}).items():
        pos = b.get("pos") or {}
        last_eq = b["eq"][-1][1] if b.get("eq") else None
        val, priced = b.get("cash", 0.0), True
        for t, p in pos.items():
            q = p.get("q") if isinstance(p, dict) else p
            r = q_in["rows"].get(t)
            if r is None:
                priced = False
                break
            val += q * r["p"]
        if priced and last_eq:
            out[name] = {"value": round(val), "prev": round(last_eq), "chg": round(val / last_eq - 1, 5)}
    return out


def market_open(now, tzname):
    if now.weekday() >= 5:
        return False
    hm = now.hour * 60 + now.minute
    return 555 <= hm <= 930 if tzname == "in" else 570 <= hm <= 960


def main():
    uni = jload("portal/universe.json")["series"]
    us = jload("us/index.json")["rows"]
    names_in = [u["t"] for u in uni]
    q_in = session([YAHOO.get(t, t + ".NS") for t in names_in], names_in, IST)
    # keep the file small for phones: the 5-minute path only for NIFTY 100, indices and ETFs; the other NIFTY 500 stocks keep the last point
    small = {u["t"] for u in uni if u["g"] == "NIFTY 500"}
    for t, r in q_in["rows"].items():
        if t in small and r.get("m"):
            r["m"], r["c"] = r["m"][-1:], r["c"][-1:]
            r.pop("vb", None)
    names_us = [r["t"] for r in us]
    q_us = session(names_us, names_us, NY)
    now = datetime.now(timezone.utc)
    q_in["open"] = market_open(now.astimezone(IST), "in") and q_in["date"] == now.astimezone(IST).date().isoformat()
    q_us["open"] = market_open(now.astimezone(NY), "us") and q_us["date"] == now.astimezone(NY).date().isoformat()
    out = {"built": now.isoformat(timespec="minutes"), "delay": "Yahoo Finance quotes, delayed by up to about 15 minutes", "in": q_in, "us": q_us}
    try:
        a = algo_marks(q_in)
        if a:
            out["algo"] = a
    except Exception as e:
        print("algo marks skipped:", e)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print(f"live: India {len(q_in['rows'])} symbols for {q_in['date']} (open {q_in['open']}), US {len(q_us['rows'])} for {q_us['date']} (open {q_us['open']}), {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("live prices failed:", e)
        sys.exit(0 if os.environ.get("LIVE_SOFT") else 1)
