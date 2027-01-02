"""
FinZoid Data Portal: builds clean, ready-to-use market data files.

Sources
  * Stock and index prices (OHLC, adjusted close, volume): Yahoo Finance via yfinance.
  * NIFTY 100 and NIFTY 500 constituents: NSE index files (ind_nifty100list.csv, ind_nifty500list.csv); 14 popular ETFs.
  * Futures and options: NSE F&O bhavcopy (daily public archive, UDiFF format).
  * Full equity market snapshot: NSE cash-market bhavcopy for the latest day.

Output (all under public/data/portal/)
  universe.json          list of tickers with name, sector, group, first date
  cal.json               the common trading calendar
  px/<TICKER>.json       columnar OHLC + adjusted close + volume aligned to cal.json
  fo/fut/<SYMBOL>.json   futures history: near, next, far contract per day
  fo/idx_stats.json      daily NIFTY / BANKNIFTY option stats (PCR, max pain, ATM IV, OI)
  fo/opt/<YYYYMMDD>.json full option chains for the last few trading days
  fo/days.json           which days are available
  cm_latest.json         latest full cash-market snapshot

Run:  python -X utf8 scripts/build_portal.py
Raw NSE zips are cached in .cache-nse/ so re-runs only fetch new days.
Made by Sumukha K Nayak.
"""
import io, json, math, os, sys, time, zipfile
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "portal"
CACHE = ROOT / ".cache-nse"
START = "2015-01-01"
FUT_DAYS = 250        # about one year of futures history
OPT_DAYS = 10         # full option chains kept for the last N trading days
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      "Referer": "https://www.nseindia.com/"}

for p in [OUT / "px", OUT / "fo" / "fut", OUT / "fo" / "opt", CACHE]:
    p.mkdir(parents=True, exist_ok=True)


def dump(path, obj):
    path.write_text(json.dumps(obj, separators=(",", ":"), allow_nan=False), encoding="utf-8")


def r2(x, nd=2):
    return None if x is None or (isinstance(x, float) and not math.isfinite(x)) else round(float(x), nd)


def fetch(url, cache_name, remember_missing=True, max_age_days=None):
    f = CACHE / cache_name
    if f.exists() and (max_age_days is None or time.time() - f.stat().st_mtime < max_age_days * 86400):
        if f.stat().st_size > 0: return f.read_bytes()
        if remember_missing: return b""  # a holiday we already know about
    try:
        r = requests.get(url, headers=UA, timeout=30)
        ok = r.status_code == 200 and len(r.content) >= 500
    except requests.RequestException:
        ok = False
    if not ok:
        if remember_missing: f.write_bytes(b"")  # remember holidays, but only for days safely in the past
        return b""
    f.write_bytes(r.content)
    time.sleep(0.35)
    return r.content


def read_zip_csv(b):
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        return pd.read_csv(z.open(z.namelist()[0]))


# ---------------------------------------------------------------- 1. Universe
INDICES = [
    ("NIFTY50", "^NSEI", "NIFTY 50", "Index"), ("BANKNIFTY", "^NSEBANK", "NIFTY Bank", "Index"),
    ("NIFTYIT", "^CNXIT", "NIFTY IT", "Index"), ("NIFTY500", "^CRSLDX", "NIFTY 500", "Index"),
    ("SENSEX", "^BSESN", "BSE Sensex", "Index"), ("INDIAVIX", "^INDIAVIX", "India VIX", "Index"),
    ("GOLDBEES", "GOLDBEES.NS", "Nippon Gold BeES (gold ETF)", "Gold & FX"), ("USDINR", "INR=X", "US dollar in rupees", "Gold & FX"),
]


# Exchange-traded funds that are widely held and traded every day (GOLDBEES is listed above under Gold & FX)
ETFS = [
    ("NIFTYBEES", "Nippon India ETF Nifty 50 BeES"), ("BANKBEES", "Nippon India ETF Nifty Bank BeES"),
    ("JUNIORBEES", "Nippon India ETF Nifty Next 50 Junior BeES"), ("MID150BEES", "Nippon India ETF Nifty Midcap 150"),
    ("ITBEES", "Nippon India ETF Nifty IT"), ("PSUBNKBEES", "Nippon India ETF Nifty PSU Bank BeES"),
    ("PHARMABEES", "Nippon India ETF Nifty Pharma"), ("CPSEETF", "CPSE ETF"), ("ICICIB22", "Bharat 22 ETF"),
    ("SILVERBEES", "Nippon India Silver ETF"), ("MON100", "Motilal Oswal Nasdaq 100 ETF"),
    ("MAFANG", "Mirae Asset NYSE FANG+ ETF"), ("HNGSNGBEES", "Nippon India ETF Hang Seng BeES"), ("LIQUIDBEES", "Nippon India ETF Nifty 1D Rate Liquid BeES"),
]


def build_universe():
    """Indices, gold and FX, then every NIFTY 500 company (group 'NIFTY 100' for the largest 100, 'NIFTY 500' for the rest), then ETFs."""
    b = fetch("https://nsearchives.nseindia.com/content/indices/ind_nifty100list.csv", "ind_nifty100list.csv", max_age_days=30)
    n100 = pd.read_csv(io.BytesIO(b))
    b5 = fetch("https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv", "ind_nifty500list.csv", max_age_days=30)
    n500 = pd.read_csv(io.BytesIO(b5))
    rows = [dict(t=t, y=y, n=n, g=g, s=g) for t, y, n, g in INDICES]
    seen = {r["t"] for r in rows}
    for df, grp in ((n100, "NIFTY 100"), (n500, "NIFTY 500")):
        for _, r in df.iterrows():
            if r["Symbol"] in seen: continue
            seen.add(r["Symbol"])
            rows.append(dict(t=r["Symbol"], y=r["Symbol"] + ".NS", n=r["Company Name"], g=grp, s=r["Industry"]))
    for t, n in ETFS:
        if t not in seen:
            rows.append(dict(t=t, y=t + ".NS", n=n, g="ETF", s="ETF"))
    return rows


# ---------------------------------------------------------------- 2. Prices
def build_prices(univ):
    import yfinance as yf
    tick = [u["y"] for u in univ]
    parts = []
    for i in range(0, len(tick), 120):  # in batches, so one failed batch does not stop the rest
        part = yf.download(tick[i:i + 120], start=START, auto_adjust=False, progress=False, group_by="ticker", threads=True)
        if len(tick[i:i + 120]) == 1:
            part.columns = pd.MultiIndex.from_product([tick[i:i + 120], part.columns])
        parts.append(part)
    raw = pd.concat(parts, axis=1)
    # drop today's partial bar before 4 pm IST
    now = pd.Timestamp.now(tz="Asia/Kolkata")
    cutoff = (now if now.hour >= 16 else now - pd.Timedelta(days=1)).normalize().tz_localize(None)
    raw = raw[raw.index <= cutoff]
    nifty = raw["^NSEI"].dropna(subset=["Close"])
    cal = [d.strftime("%Y-%m-%d") for d in nifty.index]
    # Yahoo sometimes leaves out the latest bar for a while; never replace good files with a shorter history
    try:
        old_last = json.loads((OUT / "cal.json").read_text())[-1]
    except Exception:
        old_last = None
    if old_last and cal and cal[-1] < old_last:
        raise RuntimeError(f"Yahoo returned data only to {cal[-1]}, older than the {old_last} already published")
    idx = pd.DatetimeIndex(nifty.index)
    out = []
    for u in univ:
        if u["y"] not in raw.columns.get_level_values(0):
            print("  missing", u["t"]); continue
        df = raw[u["y"]].reindex(idx)
        c = df["Close"]
        # Same cleaning rule as the main site: drop points more than 40% from the 21-day centred median
        if u["t"] != "INDIAVIX":
            med = c.rolling(21, center=True, min_periods=5).median()
            bad = (c / med - 1).abs() > 0.40
            df.loc[bad, :] = np.nan
        df.loc[df["Close"] <= 0, :] = np.nan
        valid = df["Close"].notna()
        if valid.sum() < 60:
            print("  too short", u["t"]); continue
        first = int(np.argmax(valid.values))
        df = df.iloc[first:]
        nd = 4 if u["t"] == "USDINR" else 2
        rec = dict(t=u["t"], s=first,
                   o=[r2(x, nd) for x in df["Open"]], h=[r2(x, nd) for x in df["High"]],
                   l=[r2(x, nd) for x in df["Low"]], c=[r2(x, nd) for x in df["Close"]],
                   a=[r2(x, nd) for x in df["Adj Close"]],
                   v=[None if not np.isfinite(x) else int(x) for x in df["Volume"]])
        dump(OUT / "px" / f"{u['t']}.json", rec)
        u2 = {k: u[k] for k in ("t", "n", "g", "s")}
        u2["from"] = cal[first]; u2["to"] = cal[first + int(np.flatnonzero(valid.values[first:])[-1])]
        u2["miss"] = int((~valid.values[first:]).sum())
        out.append(u2)
    dump(OUT / "cal.json", cal)
    return out, cal


# ---------------------------------------------------------------- 3. F&O
def trading_days_back(n_days, last):
    d, days = last, []
    while len(days) < n_days and (last - d).days < 500:
        if d.weekday() < 5:
            b = fetch(f"https://nsearchives.nseindia.com/content/fo/BhavCopy_NSE_FO_0_0_0_{d:%Y%m%d}_F_0000.csv.zip",
                      f"fo_{d:%Y%m%d}.zip", remember_missing=(last - d).days > 3)
            if b:
                days.append((d, b))
        d -= timedelta(days=1)
    return days[::-1]


def bs_iv(price, S, K, T, r, call):
    """Implied volatility by bisection on Black-Scholes (Black and Scholes 1973)."""
    if price <= 0 or S <= 0 or K <= 0 or T <= 0:
        return None
    intrinsic = max(0.0, (S - K * math.exp(-r * T)) if call else (K * math.exp(-r * T) - S))
    if price < intrinsic + 1e-6:
        return None
    from math import log, sqrt, exp, erf
    N = lambda x: 0.5 * (1 + erf(x / sqrt(2)))
    lo, hi = 0.005, 3.0
    for _ in range(60):
        v = 0.5 * (lo + hi)
        d1 = (log(S / K) + (r + 0.5 * v * v) * T) / (v * sqrt(T)); d2 = d1 - v * sqrt(T)
        p = S * N(d1) - K * exp(-r * T) * N(d2) if call else K * exp(-r * T) * N(-d2) - S * N(-d1)
        if p > price: hi = v
        else: lo = v
    v = 0.5 * (lo + hi)
    return None if v > 2.95 else v


def build_fo():
    now = pd.Timestamp.now(tz="Asia/Kolkata")
    last_day = now.date() if now.hour >= 19 else now.date() - timedelta(days=1)  # NSE posts the F&O file in the evening
    days = trading_days_back(FUT_DAYS, last_day)
    if len(days) < 20:
        raise RuntimeError(f"only {len(days)} F&O files could be fetched")
    print(f"  F&O days: {len(days)} ({days[0][0]} to {days[-1][0]})")
    fut = {}      # symbol -> list of rows
    stats = []
    for i, (d, b) in enumerate(days):
        df = read_zip_csv(b)
        ds = d.strftime("%Y-%m-%d")
        # Futures: keep near, next and far month per underlying
        f = df[df.FinInstrmTp.isin(["STF", "IDF"])].copy()
        f["XpryDt"] = pd.to_datetime(f["XpryDt"])
        for sym, g in f.groupby("TckrSymb"):
            g = g.sort_values("XpryDt").head(3)
            row = [ds, r2(g.UndrlygPric.iloc[0])]
            for k in range(3):
                if k < len(g):
                    x = g.iloc[k]
                    row += [x.XpryDt.strftime("%Y-%m-%d"), r2(x.ClsPric), r2(x.SttlmPric), int(x.OpnIntrst), int(x.TtlTradgVol)]
                else:
                    row += [None] * 5
            row.append(int(g.NewBrdLotQty.iloc[0]))
            fut.setdefault(sym, []).append(row)
        # Index option statistics
        o = df[df.FinInstrmTp == "IDO"].copy()
        o["XpryDt"] = pd.to_datetime(o["XpryDt"])
        for sym in ["NIFTY", "BANKNIFTY"]:
            g = o[o.TckrSymb == sym]
            if g.empty: continue
            S = float(g.UndrlygPric.iloc[0])
            ce, pe = g[g.OptnTp == "CE"], g[g.OptnTp == "PE"]
            pcr = pe.OpnIntrst.sum() / max(1, ce.OpnIntrst.sum())
            near = g[g.XpryDt == g.XpryDt.min()]
            # Max pain: the strike where option writers pay the least at expiry (near expiry)
            ks = np.sort(near.StrkPric.unique())
            nce, npe = near[near.OptnTp == "CE"], near[near.OptnTp == "PE"]
            pain = [(np.maximum(0, k - nce.StrkPric) * nce.OpnIntrst).sum() + (np.maximum(0, npe.StrkPric - k) * npe.OpnIntrst).sum() for k in ks]
            mp = float(ks[int(np.argmin(pain))]) if len(ks) else None
            # ATM implied vol from the monthly-ish expiry nearest 30 days out
            exps = sorted(g.XpryDt.unique())
            tgt = min(exps, key=lambda e: abs((pd.Timestamp(e) - pd.Timestamp(d)).days - 30))
            T = max((pd.Timestamp(tgt) - pd.Timestamp(d)).days, 1) / 365
            # ATM implied vol: median over traded out-of-the-money options within 2% of spot
            # (calls at or above spot, puts at or below), so one stale price cannot move it
            ge = g[(g.XpryDt == tgt) & (g.TtlTradgVol > 0) & ((g.StrkPric / S - 1).abs() <= 0.02)]
            ge = ge[((ge.OptnTp == "CE") & (ge.StrkPric >= S * 0.998)) | ((ge.OptnTp == "PE") & (ge.StrkPric <= S * 1.002))]
            ivs = [iv for iv in (bs_iv(float(x.ClsPric), S, float(x.StrkPric), T, 0.065, x.OptnTp == "CE") for x in ge.itertuples()) if iv]
            stats.append([ds, sym, r2(S), r2(pcr, 3), mp, r2(float(np.median(ivs)) * 100 if ivs else None),
                          pd.Timestamp(tgt).strftime("%Y-%m-%d"), int(ce.OpnIntrst.sum()), int(pe.OpnIntrst.sum()),
                          pd.Timestamp(g.XpryDt.min()).strftime("%Y-%m-%d")])
        # Full chains for the last few days
        if i >= len(days) - OPT_DAYS:
            op = df[df.FinInstrmTp.isin(["IDO", "STO"]) & ((df.OpnIntrst > 0) | (df.TtlTradgVol > 0))]
            chains = {}
            for (sym, ex), g in op.groupby(["TckrSymb", "XpryDt"]):
                g = g.sort_values(["StrkPric", "OptnTp"])
                chains.setdefault(sym, {"S": r2(g.UndrlygPric.iloc[0]), "lot": int(g.NewBrdLotQty.iloc[0]), "x": {}})
                chains[sym]["x"][ex] = [[r2(x.StrkPric), 1 if x.OptnTp == "CE" else 0, r2(x.ClsPric), r2(x.SttlmPric),
                                         int(x.OpnIntrst), int(x.ChngInOpnIntrst), int(x.TtlTradgVol)] for x in g.itertuples()]
            dump(OUT / "fo" / "opt" / f"{d:%Y%m%d}.json", chains)
    # remove option files older than the window
    keep = {f"{d:%Y%m%d}.json" for d, _ in days[-OPT_DAYS:]}
    for p in (OUT / "fo" / "opt").glob("*.json"):
        if p.name not in keep: p.unlink()
    for sym, rows in fut.items():
        dump(OUT / "fo" / "fut" / f"{sym}.json", rows)
    dump(OUT / "fo" / "idx_stats.json", stats)
    dump(OUT / "fo" / "days.json", {"fut": [days[0][0].isoformat(), days[-1][0].isoformat()],
                                     "opt": [d.isoformat() for d, _ in days[-OPT_DAYS:]],
                                     "symbols": sorted(fut.keys())})
    return days[-1]


def build_cm(last_day):
    d = last_day
    for _ in range(10):
        b = fetch(f"https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_{d:%Y%m%d}_F_0000.csv.zip", f"cm_{d:%Y%m%d}.zip", remember_missing=(last_day - d).days > 3)
        if b: break
        d -= timedelta(days=1)
    df = read_zip_csv(b)
    df = df[df.SctySrs.isin(["EQ", "BE", "BZ", "SM", "ST"])]
    rows = [[x.TckrSymb, x.SctySrs, x.ISIN, r2(x.OpnPric), r2(x.HghPric), r2(x.LwPric), r2(x.ClsPric), r2(x.PrvsClsgPric),
             int(x.TtlTradgVol), r2(x.TtlTrfVal / 1e7, 3)] for x in df.itertuples()]
    dump(OUT / "cm_latest.json", {"date": d.isoformat(), "rows": rows})
    print(f"  cash market snapshot {d}: {len(rows)} securities")


if __name__ == "__main__":
    if sys.argv[1:] == ["fo"]:  # rebuild only the F&O files
        print("F&O"); build_fo(); print("done"); sys.exit()
    # Each part runs on its own: if one source fails (NSE sometimes blocks cloud servers),
    # the files from the last good run stay in place and the rest still updates.
    print("universe")
    try:
        univ = build_universe()
    except Exception as e:
        print("  NSE index list failed, reusing the last universe:", e)
        old = json.loads((OUT / "universe.json").read_text())["series"]
        yah = {t: y for t, y, _, _ in INDICES}
        univ = [dict(t=u["t"], y=yah.get(u["t"], u["t"] + ".NS"), n=u["n"], g=u["g"], s=u["s"]) for u in old]
    print("prices")
    try:
        uni, cal = build_prices(univ)
        print(f"  {len(uni)} series, {len(cal)} days to {cal[-1]}")
        dump(OUT / "universe.json", {"built": date.today().isoformat(), "series": uni})
    except Exception as e:
        print("  price update failed, keeping the last files:", e)
    last = None
    try:
        print("F&O"); last = build_fo()
    except Exception as e:
        print("  F&O update failed, keeping the last files:", e)
    try:
        print("cash market"); build_cm(last[0] if last else date.today() - timedelta(days=1))
    except Exception as e:
        print("  cash-market update failed, keeping the last file:", e)
    print("done")
