"""
Extends public/data/market.json (ticker tape, Market Risk Desk, Investments) with the latest Yahoo Finance closes.

Unlike build_data.py it does not need the original project folders, so it can run on GitHub every day.
Each series is spliced onto its existing history at the last common date (same method as build_data.py).
Run:  python -X utf8 scripts/refresh_market.py
Made by Sumukha K Nayak.
"""
import io
import json
import time
from pathlib import Path

import pandas as pd
import requests
import yfinance as yf

P = Path(__file__).resolve().parent.parent / "public" / "data" / "market.json"
YAHOO = {"NIFTY 50": "^NSEI", "NIFTY BANK": "^NSEBANK", "NIFTY IT": "^CNXIT", "NIFTY PHARMA": "^CNXPHARMA",
         "NIFTY FMCG": "^CNXFMCG", "NIFTY METAL": "^CNXMETAL", "NIFTY AUTO": "^CNXAUTO", "NIFTY ENERGY": "^CNXENERGY",
         "NIFTY REALTY": "^CNXREALTY", "NIFTY PSU BANK": "^CNXPSUBANK", "NIFTY FIN SERVICE": "NIFTY_FIN_SERVICE.NS",
         "NIFTY INFRA": "^CNXINFRA", "INDIA VIX": "^INDIAVIX", "NIFTY GS 10YR": "LTGILTBEES.NS", "GOLD (GOLDBEES)": "GOLDBEES.NS"}


# Yahoo has no history for these, so they are filled from NSE's own daily index-close files.
NSE_FILL = {"NIFTY MIDCAP 100": "NIFTY Midcap 100", "NIFTY SMLCAP 100": "NIFTY Smallcap 100", "NIFTY MEDIA": "Nifty Media"}
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"}
_nse = {}


def nse_close(d):
    """All NSE index closes on date d (YYYY-MM-DD), or None when NSE has no file for that day."""
    if d not in _nse:
        url = f"https://nsearchives.nseindia.com/content/indices/ind_close_all_{d[8:]}{d[5:7]}{d[:4]}.csv"
        try:
            r = requests.get(url, headers=UA, timeout=20)
            _nse[d] = pd.read_csv(io.StringIO(r.text)).set_index("Index Name")["Closing Index Value"] if r.ok and r.text.startswith("Index Name") else None
        except Exception:
            _nse[d] = None
        time.sleep(0.2)
    return _nse[d]


def fill_from_nse(df, m):
    changed = False
    for name, nse in NSE_FILL.items():
        if name not in df:
            continue
        valid = df[name].dropna()
        if not len(valid):
            continue
        # the true last date: older files were forward-filled, which left a run of repeated values at the end
        vals, j = valid.values, len(valid) - 1
        while j > 0 and vals[j] == vals[j - 1]:
            j -= 1
        last = valid.index[j]
        todo = [d for d in df.index if d > last]
        base = nse_close(last) if todo else None
        if base is None or nse not in base:
            continue
        k = valid.loc[last] / base[nse]
        n = 0
        for d in todo:
            s = nse_close(d)
            df.loc[d, name] = round(float(s[nse] * k), 2) if s is not None and nse in s else float("nan")
            n += s is not None and nse in s
        m.setdefault("notes", {})[name] = f"NSE file to {last}, then NSE daily index closes (ind_close_all)"
        print(f"{name}: {n} days filled from NSE after {last} (scale {k:.4f})")
        changed = changed or n > 0
    return changed


def last_full_day():
    """Latest date with a finished NSE session: today only after 4 pm IST (Yahoo shows a partial bar during the day)."""
    now = pd.Timestamp.now(tz="Asia/Kolkata")
    return (now if now.hour >= 16 else now - pd.Timedelta(days=1)).strftime("%Y-%m-%d")


def main():
    m = json.loads(P.read_text(encoding="utf-8"))
    df = pd.DataFrame(m["series"], index=m["date"])
    start = (pd.Timestamp(df.index[-1]) - pd.Timedelta(days=45)).strftime("%Y-%m-%d")
    y = yf.download(list(YAHOO.values()) + ["^GSPC", "INR=X"], start=start, progress=False, auto_adjust=False)["Close"]
    y.index = y.index.strftime("%Y-%m-%d")
    y = y[y.index <= last_full_day()]
    y["SPX_INR"] = y["^GSPC"] * y["INR=X"].ffill()
    YAHOO["S&P 500 (INR)"] = "SPX_INR"
    nifty_new = y["^NSEI"].dropna()
    new_dates = [d for d in nifty_new.index if d > df.index[-1]]
    if not new_dates:
        print("market.json already up to date:", df.index[-1])
        if fill_from_nse(df, m):
            write(m, df)
        return
    df = df.reindex(list(df.index) + new_dates)
    for name, sym in YAHOO.items():
        if name not in df or sym not in y: continue
        a, b = df[name].dropna(), y[sym].dropna()
        last = m.get("last", {}).get(name) or (a.index[-1] if len(a) else None)
        if last is None: continue
        common = [d for d in b.index if d <= last and d in a.index]
        if not common: continue  # series ended long ago (e.g. midcap file): leave it
        k = a.loc[common[-1]] / b.loc[common[-1]]
        for d in b.index:
            if d > last and d in df.index: df.loc[d, name] = round(float(b.loc[d] * k), 2)
    # no forward fill here: a re-run must never stretch a series that stopped long ago
    fill_from_nse(df, m)
    write(m, df)
    print(f"market.json extended by {len(new_dates)} days to {df.index[-1]}")


def write(m, df):
    m["date"] = df.index.tolist()
    m["series"] = {c: [None if pd.isna(v) else round(float(v), 2) for v in df[c]] for c in df.columns}
    m["last"] = {c: df[c].last_valid_index() for c in df.columns}
    P.write_text(json.dumps(m, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
