"""Daily analytics for FinZoid, built after the price, F&O and news data.

Writes public/data/insights/:
  brief.json        the evening market risk report
  volfc.json        next-day volatility forecasts (EWMA, GARCH, HAR, rough) with an out-of-sample scoreboard
  volfc_ledger.json every live forecast as it was made, scored the next day (never rewritten)
  iv_latest.json    IV level, IV rank and percentile, skew, realised vol and term structure for every F&O underlying
  iv_hist.json      daily ATM IV and skew history per underlying (built up day by day)
  flows.json        participant-wise open interest (FII, DII, Pro, Client) from NSE
  credit_watch.json daily Merton distance to default for the 122 companies of the credit project
  mf/index.json, mf/<code>.json   NAV history of popular mutual funds (mfapi.in, AMFI data)

Run: python -X utf8 scripts/build_insights.py [part ...]   parts: iv flows vol credit mf brief ta fund liq deliv deals climate algo lab us (default all)
"""
import io, json, math, sys, time
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_portal import fetch, read_zip_csv, bs_iv, dump, r2, UA, CACHE  # noqa: E402
from build_climate import build_climate  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
OUT = DATA / "insights"
PORTAL = DATA / "portal"
IST = pd.Timestamp.now(tz="Asia/Kolkata")
R = 0.065
(OUT / "mf").mkdir(parents=True, exist_ok=True)


def jload(p, default=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except Exception:
        return default


def nz(x):
    return None if x is None or (isinstance(x, float) and not math.isfinite(x)) else x


def fo_days():
    """Trading days with an F&O bhavcopy already in the local cache, oldest first."""
    days = []
    for p in sorted(CACHE.glob("fo_*.zip")):
        if p.stat().st_size > 0:
            days.append((datetime.strptime(p.stem[3:], "%Y%m%d").date(), p))
    return days[-260:]


# ------------------------------------------------------------------ 1. implied volatility analytics
def iv_for(g, S, d, near_pct):
    """ATM IV and 95/105 skew for one underlying on one day, at the expiry nearest 30 days."""
    exps = sorted(g.XpryDt.unique())
    exps = [e for e in exps if (pd.Timestamp(e).date() - d).days >= 3] or exps
    if not exps:
        return None, None, None
    tgt = min(exps, key=lambda e: abs((pd.Timestamp(e).date() - d).days - 30))
    T = max((pd.Timestamp(tgt).date() - d).days, 1) / 365
    ge = g[(g.XpryDt == tgt) & (g.TtlTradgVol > 0)]
    near = ge[(ge.StrkPric / S - 1).abs() <= near_pct]
    near = near[((near.OptnTp == "CE") & (near.StrkPric >= S * 0.998)) | ((near.OptnTp == "PE") & (near.StrkPric <= S * 1.002))]
    ivs = [v for v in (bs_iv(float(x.ClsPric), S, float(x.StrkPric), T, R, x.OptnTp == "CE") for x in near.itertuples()) if v]
    atm = float(np.median(ivs)) if ivs else None

    def at(kind, m):
        q = ge[ge.OptnTp == kind]
        if q.empty:
            return None
        x = q.iloc[(q.StrkPric / S - m).abs().argsort()[:1]].iloc[0]
        if abs(x.StrkPric / S - m) > 0.03:
            return None
        return bs_iv(float(x.ClsPric), S, float(x.StrkPric), T, R, kind == "CE")
    p95, c105 = at("PE", 0.95), at("CE", 1.05)
    skew = (p95 - c105) if (p95 and c105) else None
    return atm, skew, pd.Timestamp(tgt).strftime("%Y-%m-%d")


def term_structure(g, S, d):
    out = []
    for e in sorted(g.XpryDt.unique()):
        days_ = (pd.Timestamp(e).date() - d).days
        if days_ < 2 or days_ > 400:
            continue
        T = days_ / 365
        ge = g[(g.XpryDt == e) & (g.TtlTradgVol > 0) & ((g.StrkPric / S - 1).abs() <= 0.03)]
        ge = ge[((ge.OptnTp == "CE") & (ge.StrkPric >= S * 0.998)) | ((ge.OptnTp == "PE") & (ge.StrkPric <= S * 1.002))]
        ivs = [v for v in (bs_iv(float(x.ClsPric), S, float(x.StrkPric), T, R, x.OptnTp == "CE") for x in ge.itertuples()) if v]
        if ivs:
            out.append([pd.Timestamp(e).strftime("%Y-%m-%d"), days_, r2(float(np.median(ivs)) * 100)])
    return out


def _ncdf(x):
    # Abramowitz and Stegun 7.1.26 (error below 1.5e-7), vectorised
    z = np.abs(x) / math.sqrt(2)
    t = 1 / (1 + 0.3275911 * z)
    y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * np.exp(-z * z)
    return 0.5 * (1 + np.sign(x) * y)


def iv_vec(price, S, K, T, call, r=R):
    """Black-Scholes implied volatility for whole arrays by bisection (same method as bs_iv, vectorised)."""
    price, S, K, T = (np.asarray(a, float) for a in (price, S, K, T))
    disc = np.exp(-r * T)
    intrinsic = np.where(call, np.maximum(S - K * disc, 0), np.maximum(K * disc - S, 0))
    ok = (price > intrinsic + 1e-6) & (price > 0) & (T > 0)
    lo, hi = np.full(price.shape, 0.005), np.full(price.shape, 3.0)
    sq = np.sqrt(T)
    for _ in range(50):
        v = 0.5 * (lo + hi)
        d1 = (np.log(S / K) + (r + 0.5 * v * v) * T) / (v * sq)
        d2 = d1 - v * sq
        p = np.where(call, S * _ncdf(d1) - K * disc * _ncdf(d2), K * disc * _ncdf(-d2) - S * _ncdf(-d1))
        up = p > price
        hi = np.where(up, v, hi)
        lo = np.where(up, lo, v)
    v = 0.5 * (lo + hi)
    return np.where(ok & (v < 2.95), v, np.nan)


IDXS = ("NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "NIFTYNXT50")


def day_iv(df, d):
    """ATM IV and 95/105 skew for every underlying on one day, at its expiry nearest 30 days."""
    o = df[df.FinInstrmTp.isin(["IDO", "STO"]) & (df.TtlTradgVol > 0)].copy()
    o["XpryDt"] = pd.to_datetime(o["XpryDt"])
    o["dte"] = (o.XpryDt - pd.Timestamp(d)).dt.days
    ex = o[o.dte >= 3][["TckrSymb", "XpryDt", "dte"]].drop_duplicates()
    ex["dist"] = (ex.dte - 30).abs()
    tgt = ex.sort_values("dist").groupby("TckrSymb").XpryDt.first()
    o = o[o.XpryDt == o.TckrSymb.map(tgt)]
    o["m"] = o.StrkPric / o.UndrlygPric
    o = o[(o.m > 0.9) & (o.m < 1.1)]
    call = (o.OptnTp == "CE").values
    o["iv"] = iv_vec(o.ClsPric.values, o.UndrlygPric.values, o.StrkPric.values, o.dte.values / 365, call)
    out = {}
    for sym, g in o.groupby("TckrSymb"):
        S = float(g.UndrlygPric.iloc[0])
        w = 0.02 if sym in IDXS else 0.04
        a = g[((g.m - 1).abs() <= w) & (((g.OptnTp == "CE") & (g.m >= 0.998)) | ((g.OptnTp == "PE") & (g.m <= 1.002)))].iv.dropna()
        atm = float(a.median()) if len(a) else None

        def at(kind, m):
            q = g[(g.OptnTp == kind) & g.iv.notna()]
            if q.empty:
                return None
            x = q.iloc[(q.m - m).abs().argsort()[:1]].iloc[0]
            return float(x.iv) if abs(x.m - m) <= 0.03 else None
        p95, c105 = at("PE", 0.95), at("CE", 1.05)
        out[sym] = [r2(S), r2(atm * 100) if atm else None, r2((p95 - c105) * 100) if (p95 and c105) else None]
    return out


def build_iv():
    days = fo_days()
    hist = jload(OUT / "iv_hist.json", {"d": [], "s": {}})
    have = set(hist["d"])
    todo = [(d, p) for d, p in days if d.isoformat() not in have]
    print(f"  IV: {len(todo)} new days to process")
    t0 = time.time()
    last_df, last_d = None, None
    for d, p in todo:
        df = read_zip_csv(p.read_bytes())
        ds = d.isoformat()
        hist["d"].append(ds)
        for sym, v in day_iv(df, d).items():
            hist["s"].setdefault(sym, {})[ds] = v
        last_df, last_d = df, d
    if last_df is not None:
        last_df = last_df[last_df.FinInstrmTp.isin(["IDO", "STO"])].copy()
        last_df["XpryDt"] = pd.to_datetime(last_df["XpryDt"])
    # keep a rolling year
    hist["d"] = sorted(set(hist["d"]))[-260:]
    keep = set(hist["d"])
    for sym in list(hist["s"]):
        hist["s"][sym] = {k: v for k, v in hist["s"][sym].items() if k in keep}
        if not hist["s"][sym]:
            del hist["s"][sym]
    dump(OUT / "iv_hist.json", hist)
    print(f"  IV history: {len(hist['s'])} underlyings, {len(hist['d'])} days ({time.time() - t0:.0f}s)")

    # latest snapshot with rank, percentile, realised vol and term structure
    if last_df is None:
        d, p = days[-1]
        last_df = read_zip_csv(p.read_bytes())
        last_df = last_df[last_df.FinInstrmTp.isin(["IDO", "STO"])].copy()
        last_df["XpryDt"] = pd.to_datetime(last_df["XpryDt"])
        last_d = d
    latest = {}
    for sym, series in hist["s"].items():
        ds = sorted(series)
        if not ds or ds[-1] != last_d.isoformat():
            continue
        S = np.array([series[k][0] for k in ds], float)
        iv = np.array([np.nan if series[k][1] is None else series[k][1] for k in ds], float)
        cur = iv[-1]
        if not np.isfinite(cur):
            continue
        past = iv[np.isfinite(iv)]
        lr = np.diff(np.log(S))
        rv20 = float(np.std(lr[-20:], ddof=1) * math.sqrt(252) * 100) if len(lr) >= 20 else None
        lo, hi = float(past.min()), float(past.max())
        g = last_df[last_df.TckrSymb == sym]
        latest[sym] = {
            "S": r2(S[-1]), "iv": r2(cur), "skew": series[ds[-1]][2],
            "rank": r2((cur - lo) / (hi - lo) * 100 if hi > lo else None, 1),
            "pct": r2(float((past < cur).mean() * 100), 1), "lo": r2(lo), "hi": r2(hi), "n": int(len(past)),
            "rv20": r2(rv20), "vrp": r2(cur - rv20 if rv20 else None),
            "iv5": r2(float(iv[-6]) if len(iv) > 5 and np.isfinite(iv[-6]) else None),
            "term": term_structure(g, float(S[-1]), last_d),
        }
    dump(OUT / "iv_latest.json", {"date": last_d.isoformat(), "rows": latest})
    print(f"  IV snapshot {last_d}: {len(latest)} underlyings")


# ------------------------------------------------------------------ 2. participant-wise open interest
PCOLS = {"Future Index Long": "fil", "Future Index Short": "fis", "Future Stock Long": "fsl", "Future Stock Short": "fss",
         "Option Index Call Long": "icl", "Option Index Put Long": "ipl", "Option Index Call Short": "ics", "Option Index Put Short": "ips",
         "Total Long Contracts": "tl", "Total Short Contracts": "ts"}


def build_flows():
    days = fo_days()
    out = {"d": [], "p": {k: {v: [] for v in PCOLS.values()} for k in ("Client", "DII", "FII", "Pro")}}
    for d, _ in days:
        b = fetch(f"https://nsearchives.nseindia.com/content/nsccl/fao_participant_oi_{d:%d%m%Y}.csv", f"poi_{d:%Y%m%d}.csv",
                  remember_missing=(IST.date() - d).days > 3)
        if not b:
            continue
        try:
            lines = b.decode("utf-8", "replace").splitlines()
            hdr = next(i for i, l in enumerate(lines) if l.lower().startswith("client type"))
            df = pd.read_csv(pd.io.common.StringIO("\n".join(lines[hdr:])))
            df.columns = [c.strip() for c in df.columns]
            df["Client Type"] = df["Client Type"].astype(str).str.strip()
            rows = {r["Client Type"]: r for _, r in df.iterrows()}
            if not all(k in rows for k in out["p"]):
                continue
            out["d"].append(d.isoformat())
            for k in out["p"]:
                for col, key in PCOLS.items():
                    out["p"][k][key].append(int(float(str(rows[k][col]).replace(",", ""))))
        except Exception as e:  # format change on one day should not stop the rest
            print("   participant file", d, "skipped:", e)
    dump(OUT / "flows.json", out)
    print(f"  participant OI: {len(out['d'])} days")


# ------------------------------------------------------------------ 3. volatility forecasts
def px(t):
    r = jload(PORTAL / "px" / f"{t}.json")
    cal = jload(PORTAL / "cal.json")
    n = len(r["c"])
    df = pd.DataFrame({"o": r["o"], "h": r["h"], "l": r["l"], "c": r["c"]}, index=pd.to_datetime(cal[r["s"]:r["s"] + n]))
    return df.dropna()


def daily_var(df):
    """Daily variance proxy: overnight gap squared plus the Garman-Klass range estimate of the session."""
    o, h, l, c = (df[k].values for k in "ohlc")
    pc = np.r_[np.nan, c[:-1]]
    gk = 0.5 * np.log(h / l) ** 2 - (2 * math.log(2) - 1) * np.log(c / o) ** 2
    on = np.log(o / pc) ** 2
    v = np.maximum(gk, 0) + np.nan_to_num(on)
    rc = np.log(c / pc)
    bad = ~np.isfinite(v) | (v <= 0)
    v[bad] = np.nan_to_num(rc[bad] ** 2)
    return np.maximum(v, 1e-8), rc


def fit_garch(r):
    """GARCH(1,1) with variance targeting, maximum likelihood over a grid (vectorised over all grid points)."""
    r = r[np.isfinite(r)]
    s2 = r.var()
    A, B = np.meshgrid(np.arange(0.02, 0.21, 0.01), np.arange(0.70, 0.98, 0.01))
    A, B = A.ravel(), B.ravel()
    ok = A + B < 0.995
    A, B = A[ok], B[ok]
    W = s2 * (1 - A - B)
    h = np.full_like(A, s2)
    ll = np.zeros_like(A)
    for x in r:
        ll += np.log(h) + x * x / h
        h = W + A * x * x + B * h
    i = int(np.argmin(ll))
    return float(W[i]), float(A[i]), float(B[i])


def hurst(logv):
    """Roughness H from the variogram of log volatility over lags 1 to 10 days."""
    lv = 0.5 * logv
    lags = np.arange(1, 11)
    m = [np.mean((lv[k:] - lv[:-k]) ** 2) for k in lags]
    slope = np.polyfit(np.log(lags), np.log(m), 1)[0]
    return float(np.clip(slope / 2, 0.03, 0.4))


def rough_weights(H, L=500, delta=1.0):
    """Gatheral, Jaisson and Rosenbaum (2018) prediction kernel for log variance, discretised at day midpoints."""
    k = np.arange(L) + 0.5
    w = 1.0 / ((k + delta) * k ** (H + 0.5))
    return w / w.sum()


def qlike(a, f):
    x = a / f
    return x - np.log(x) - 1


def dm_test(la, lb, lag=5):
    d = la - lb
    d = d[np.isfinite(d)]
    n = len(d)
    if n < 30:
        return None, None
    m = d.mean()
    dc = d - m
    v = np.mean(dc * dc) + 2 * sum((1 - k / (lag + 1)) * np.mean(dc[k:] * dc[:-k]) for k in range(1, lag + 1))
    t = m / math.sqrt(max(v, 1e-18) / n)
    return float(t), float(math.erfc(abs(t) / math.sqrt(2)))


def forecasts_for(t, eval_n=500, fit_n=1000, refit=21):
    df = px(t)
    v, rc = daily_var(df)
    lv = np.log(v)
    dates = df.index
    N = len(v)
    start = max(fit_n + 30, N - eval_n - 1)
    fc = {m: np.full(N, np.nan) for m in ("ewma", "garch", "har", "rough")}
    # EWMA on squared close-to-close returns (RiskMetrics, lambda 0.94)
    e = np.nanvar(rc[1:60])
    ew = np.full(N, np.nan)
    for i in range(1, N):
        x = rc[i] if np.isfinite(rc[i]) else 0.0
        e = 0.94 * e + 0.06 * x * x
        ew[i] = e
    fc["ewma"] = ew  # forecast made at the close of day i for day i+1
    # rough predictor input: log variance; weights depend on H re-estimated at each refit
    pars = {}
    rough_raw = np.full(N, np.nan)
    for i in range(start, N):
        if (i - start) % refit == 0 or not pars:
            lo = i - fit_n + 1
            W, A, B = fit_garch(rc[lo:i + 1])
            # HAR on log variance: tomorrow on today, last week, last month
            X, y = [], []
            for j in range(lo + 22, i):
                X.append([1, lv[j], lv[j - 4:j + 1].mean(), lv[j - 21:j + 1].mean()])
                y.append(lv[j + 1])
            X, y = np.array(X), np.array(y)
            beta = np.linalg.lstsq(X, y, rcond=None)[0]
            s2 = float(np.var(y - X @ beta))
            H = hurst(lv[lo:i + 1])
            w = rough_weights(H)
            # bias factor for the rough predictor from the past year only
            preds = [np.exp(np.dot(w[:min(500, j + 1)] / w[:min(500, j + 1)].sum(), lv[j::-1][:min(500, j + 1)])) for j in range(i - 251, i)]
            bias = float(np.mean(v[i - 250:i + 1]) / np.mean(preds))
            pars = dict(W=W, A=A, B=B, beta=beta, s2=s2, H=H, w=w, bias=bias, since=i)
            # garch variance path from the start of the window
            hg = float(np.var(rc[lo:i + 1][np.isfinite(rc[lo:i + 1])]))
            for j in range(lo, i + 1):
                x = rc[j] if np.isfinite(rc[j]) else 0.0
                hg = W + A * x * x + B * hg
            pars["hg"] = hg
        else:
            x = rc[i] if np.isfinite(rc[i]) else 0.0
            pars["hg"] = pars["W"] + pars["A"] * x * x + pars["B"] * pars["hg"]
        fc["garch"][i] = pars["hg"]
        b = pars["beta"]
        fc["har"][i] = math.exp(b[0] + b[1] * lv[i] + b[2] * lv[i - 4:i + 1].mean() + b[3] * lv[i - 21:i + 1].mean() + 0.5 * pars["s2"])
        L = min(500, i + 1)
        w = pars["w"][:L] / pars["w"][:L].sum()
        rough_raw[i] = math.exp(np.dot(w, lv[i::-1][:L]))
        fc["rough"][i] = rough_raw[i] * pars["bias"]
    ann = lambda x: None if x is None or not np.isfinite(x) else round(math.sqrt(x * 252) * 100, 2)
    idx = list(range(start, N - 1))
    act = v[[i + 1 for i in idx]]
    score = {}
    for m in fc:
        f = fc[m][idx]
        lq = qlike(act, f)
        score[m] = {"qlike": round(float(np.mean(lq)), 4),
                    "rmse": round(float(np.sqrt(np.mean((np.sqrt(act * 252) - np.sqrt(f * 252)) ** 2)) * 100), 3)}
    base = qlike(act, fc["ewma"][idx])
    for m in fc:
        if m == "ewma":
            continue
        tstat, p = dm_test(qlike(act, fc[m][idx]), base)
        score[m]["dm_t"] = round(tstat, 2) if tstat is not None else None
        score[m]["dm_p"] = round(p, 4) if p is not None else None
        score[m]["gain"] = round(float(1 - np.mean(qlike(act, fc[m][idx])) / np.mean(base)) * 100, 2)
    show = list(range(max(start, N - 250), N))
    return {
        "d": [dates[i].strftime("%Y-%m-%d") for i in show],
        "act": [ann(v[i]) for i in show],
        **{m: [ann(fc[m][i - 1]) if i - 1 >= start else None for i in show] for m in fc},  # forecast for day i, made at i-1
        "next": {m: ann(fc[m][N - 1]) for m in fc},
        "made": dates[N - 1].strftime("%Y-%m-%d"),
        "H": round(pars["H"], 3), "garch_par": {"alpha": round(pars["A"], 3), "beta": round(pars["B"], 3)},
        "score": score, "n_eval": len(idx), "eval_from": dates[idx[0] + 1].strftime("%Y-%m-%d"),
    }, v, dates


def build_vol():
    out, ledger = {}, jload(OUT / "volfc_ledger.json", {"rows": []})
    for t in ("NIFTY50", "BANKNIFTY"):
        res, v, dates = forecasts_for(t)
        out[t] = res
        dmap = {d.strftime("%Y-%m-%d"): i for i, d in enumerate(dates)}
        # log today's live forecast once, and score past live forecasts whose next day has arrived
        if not any(r["t"] == t and r["made"] == res["made"] for r in ledger["rows"]):
            ledger["rows"].append({"t": t, "made": res["made"], "fc": res["next"], "act": None, "for": None})
        for r in ledger["rows"]:
            if r["t"] == t and r["act"] is None and r["made"] in dmap and dmap[r["made"]] + 1 < len(v):
                j = dmap[r["made"]] + 1
                r["act"] = round(math.sqrt(v[j] * 252) * 100, 2)
                r["for"] = dates[j].strftime("%Y-%m-%d")
        print(f"  vol forecasts {t}: H={res['H']}, scored {res['n_eval']} days, rough gain {res['score']['rough'].get('gain')}%")
    dump(OUT / "volfc.json", {"built": IST.strftime("%Y-%m-%dT%H:%M+05:30"), "idx": out})
    dump(OUT / "volfc_ledger.json", ledger)


# ------------------------------------------------------------------ 4. credit early warning
def ncdf(x):
    return 0.5 * math.erfc(-x / math.sqrt(2))


def merton(E, D, sE, r=R, T=1.0):
    s = sE * E / (E + D)
    V = E + D
    for _ in range(100):
        V = E + D * math.exp(-r * T)
        for _ in range(60):
            d1 = (math.log(V / D) + (r + 0.5 * s * s) * T) / (s * math.sqrt(T))
            c = V * ncdf(d1) - D * math.exp(-r * T) * ncdf(d1 - s * math.sqrt(T))
            step = (c - E) / max(ncdf(d1), 1e-8)
            V = max(V - step, E)
            if abs(step) / V < 1e-10:
                break
        d1 = (math.log(V / D) + (r + 0.5 * s * s) * T) / (s * math.sqrt(T))
        sn = sE * E / (max(ncdf(d1), 1e-8) * V)
        if abs(sn - s) < 1e-9:
            s = sn
            break
        s = 0.5 * s + 0.5 * sn
    return V, s


def build_credit():
    import yfinance as yf
    book = jload(DATA / "credit_book.json")
    B, par = book["book"], book["tables"]["params"]["merton_calibration"]
    hist = jload(DATA / "credit_history.json", {})
    syms = B["symbol"]
    raw = yf.download([s + ".NS" for s in syms], period="2y", interval="1d", auto_adjust=True, progress=False, threads=True)["Close"]
    raw = raw[raw.index <= (IST.tz_localize(None).normalize() if IST.hour >= 16 else IST.tz_localize(None).normalize() - pd.Timedelta(days=1))]
    rows = []
    for i, s in enumerate(syms):
        col = s + ".NS"
        if col not in raw or raw[col].dropna().shape[0] < 300:
            continue
        p = raw[col].dropna()
        E0, D = float(B["E"][i]), float(B["D"][i])
        ref_month = (hist.get(s) or {}).get("date", [None])[-1]
        pref = p[p.index.strftime("%Y-%m") <= ref_month].iloc[-1] if ref_month and (p.index.strftime("%Y-%m") <= ref_month).any() else p.iloc[-252]
        lr = np.log(p / p.shift(1))
        series = []
        for j in range(len(p) - 130, len(p)):
            sE = float(lr.iloc[j - 251:j + 1].std() * math.sqrt(252))
            E = E0 * float(p.iloc[j] / pref)
            mu = float(np.clip(p.iloc[j] / p.iloc[j - 251] - 1, -0.5, 0.5))
            if D <= 0 or sE <= 0:
                dd = 15.0
            else:
                V, sA = merton(E, D, sE)
                dd = (math.log(V / D) + (mu - 0.5 * sA * sA)) / sA
                dd = max(-15.0, min(15.0, dd))
            pd_ = max(1 / (1 + math.exp(-(par["intercept_prior_corrected"] + par["slope_dd"] * dd))), 0.0003)
            series.append((p.index[j].strftime("%Y-%m-%d"), dd, pd_))
        d_now, dd_now, pd_now = series[-1]
        pd_1m, pd_6m = series[-22][2], series[0][2]
        rows.append({"s": s, "n": B["name"][i], "sec": B["sector"][i], "grade0": B["grade"][i], "D": D, "E": round(E0 * float(p.iloc[-1] / pref), 1),
                     "sE": round(float(lr.iloc[-252:].std() * math.sqrt(252)), 4), "dd": round(dd_now, 2), "pd": pd_now, "pd1m": pd_1m, "pd6m": pd_6m,
                     "ratio6m": round(pd_now / pd_6m, 2), "flag_up": pd_now / pd_6m >= 2.5 and pd_now >= 0.005, "flag_hi": pd_now >= 0.03,
                     "spark": [round(x[2], 6) for x in series[::5]]})
    rows.sort(key=lambda r: -r["ratio6m"])
    dump(OUT / "credit_watch.json", {"date": rows[0]["spark"] and d_now, "rows": rows,
                                     "note": "Debt is from the latest annual balance sheet in the credit project; equity value and volatility update every trading day."})
    print(f"  credit watch: {len(rows)} companies, {sum(r['flag_up'] for r in rows)} with PD up 2.5x in 6 months, {sum(r['flag_hi'] for r in rows)} above 3%")


# ------------------------------------------------------------------ 5. mutual funds
MF = [
    ("Large cap", ["Nippon India Large Cap Fund", "ICICI Prudential Large Cap Fund", "SBI Large Cap Fund", "Mirae Asset Large Cap Fund", "HDFC Large Cap Fund"]),
    ("Index", ["UTI Nifty 50 Index Fund", "HDFC Nifty 50 Index Fund", "ICICI Prudential Nifty Next 50 Index Fund", "Motilal Oswal Nifty Midcap 150 Index Fund", "Motilal Oswal Nasdaq 100 Fund of Fund"]),
    ("Flexi cap", ["Parag Parikh Flexi Cap Fund", "HDFC Flexi Cap Fund", "Kotak Flexicap Fund", "UTI Flexi Cap Fund"]),
    ("Mid cap", ["HDFC Mid Cap Fund", "Kotak Midcap Fund", "Motilal Oswal Midcap Fund", "Axis Midcap Fund"]),
    ("Small cap", ["Nippon India Small Cap Fund", "SBI Small Cap Fund", "Axis Small Cap Fund", "Quant Small Cap Fund", "HDFC Small Cap Fund"]),
    ("Tax saver (ELSS)", ["Mirae Asset ELSS Tax Saver Fund", "Axis ELSS Tax Saver Fund", "Quant ELSS Tax Saver Fund"]),
    ("Hybrid", ["ICICI Prudential Balanced Advantage Fund", "HDFC Balanced Advantage Fund", "SBI Equity Hybrid Fund"]),
    ("Debt", ["HDFC Liquid Fund", "ICICI Prudential Corporate Bond Fund", "SBI Magnum Gilt Fund", "HDFC Short Term Debt Fund"]),
    ("Sector and gold", ["ICICI Prudential Technology Fund", "SBI Healthcare Opportunities Fund", "SBI Gold Fund", "Nippon India Pharma Fund"]),
]


def build_mf():
    codes = jload(ROOT / "scripts" / "mf_codes.json", {})
    s = requests.Session()
    s.headers.update({"User-Agent": UA["User-Agent"]})
    index = []
    for cat, names in MF:
        for name in names:
            if name not in codes:
                try:
                    res = s.get("https://api.mfapi.in/mf/search", params={"q": name + " direct growth"}, timeout=30).json()
                    toks = [w for w in name.lower().replace("-", " ").split() if w not in ("fund", "of")]
                    extra = ("&", " and ", "index", "etf", "fof", "50", "150") 
                    def okname(n):
                        n = n.lower().replace("-", " ")
                        return all(t in n for t in toks) and not any(e in n and e.strip() not in name.lower() for e in extra)
                    cand = [x for x in res if "direct" in x["schemeName"].lower() and "growth" in x["schemeName"].lower() and okname(x["schemeName"])
                            and not any(w in x["schemeName"].lower() for w in ("idcw", "dividend", "bonus", "payout", "reinvest"))]
                    if cand:
                        codes[name] = min(cand, key=lambda x: len(x["schemeName"]))["schemeCode"]
                except Exception as e:
                    print("   search failed", name, e)
            code = codes.get(name)
            if not code:
                continue
            try:
                j = s.get(f"https://api.mfapi.in/mf/{code}", timeout=60).json()
                pts = sorted((datetime.strptime(x["date"], "%d-%m-%Y").date(), float(x["nav"])) for x in j["data"] if float(x["nav"]) > 0)
                pts = [p for p in pts if p[0] >= date(2013, 1, 1)]
                if len(pts) < 250:
                    continue
                dump(OUT / "mf" / f"{code}.json", {"code": code, "name": j["meta"]["scheme_name"], "house": j["meta"].get("fund_house"),
                                                   "d": [p[0].isoformat() for p in pts], "nav": [round(p[1], 4) for p in pts]})
                index.append({"code": code, "cat": cat, "name": j["meta"]["scheme_name"], "house": j["meta"].get("fund_house"),
                              "from": pts[0][0].isoformat(), "to": pts[-1][0].isoformat(), "nav": round(pts[-1][1], 4)})
            except Exception as e:
                print("   NAV failed", name, e)
            time.sleep(0.3)
    (ROOT / "scripts" / "mf_codes.json").write_text(json.dumps(codes, indent=1), encoding="utf-8")
    dump(OUT / "mf" / "index.json", {"built": IST.strftime("%Y-%m-%d"), "funds": index})
    print(f"  mutual funds: {len(index)} schemes")


# ------------------------------------------------------------------ 6. the evening risk brief
def pctile(arr, x):
    a = np.asarray([y for y in arr if y is not None and np.isfinite(y)], float)
    return float((a < x).mean() * 100) if len(a) else None


def build_brief():
    uni = jload(PORTAL / "universe.json")["series"]
    cal = jload(PORTAL / "cal.json")
    n50 = px("NIFTY50")
    c = n50.c.values
    r = np.diff(np.log(c))
    last = n50.index[-1].strftime("%Y-%m-%d")
    win = r[-500:]
    var99 = -float(np.quantile(win, 0.01))
    es99 = -float(win[win <= -var99].mean())
    lam, e = 0.94, float(np.var(r[-750:-500]))
    zs = []
    for x in r[-500:]:
        zs.append(x / math.sqrt(e))
        e = lam * e + (1 - lam) * x * x
    zs = np.array(zs)
    fvar = -float(np.quantile(zs, 0.01)) * math.sqrt(e)
    fes = -float(zs[zs <= np.quantile(zs, 0.01)].mean()) * math.sqrt(e)
    vix = px("INDIAVIX")
    vx = vix.c.values
    rv20 = float(np.std(r[-20:], ddof=1) * math.sqrt(252) * 100)
    rv_hist = [float(np.std(r[i - 20:i], ddof=1) * math.sqrt(252) * 100) for i in range(len(r) - 250, len(r))]
    # option indicators
    stats = [s for s in jload(PORTAL / "fo" / "idx_stats.json", []) if s[1] == "NIFTY"]
    ivs = [s[5] for s in stats]
    s_last = stats[-1] if stats else None
    # breadth from the full cash market (corporate actions removed)
    cm = jload(PORTAL / "cm_latest.json", {"rows": []})
    adv = dec = 0
    for x in cm["rows"]:
        if x[1] != "EQ" or not x[7] or not x[3]:
            continue
        if not (0.5 <= x[3] / x[7] <= 2):
            continue
        adv += x[6] > x[7]
        dec += x[6] < x[7]
    # NIFTY 100 movers
    mv = []
    for u in uni:
        if u["g"] == "Index" or u["s"] in ("Index", "Commodity", "Currency", "Gold & FX"):
            continue
        p = jload(PORTAL / "px" / f"{u['t']}.json")
        if not p:
            continue
        a = [x for x in p["a"] if x is not None]
        if len(a) > 1 and cal[p["s"] + len(p["a"]) - 1] == last:
            ch = a[-1] / a[-2] - 1
            if abs(ch) < 0.15:  # larger one-day moves in this list are split or bonus mismatches in the source
                mv.append((u["t"], u["n"], ch, u["s"]))
    mv.sort(key=lambda x: x[2])
    # sectors: equal-weighted move of the NIFTY 100 stocks in each sector
    by = {}
    for _, _, ch, sec in mv:
        by.setdefault(sec, []).append(ch)
    sect = sorted(((k, float(np.mean(v)), len(v)) for k, v in by.items() if len(v) >= 2), key=lambda x: -x[1])
    # participant positions
    fl = jload(OUT / "flows.json")
    fii = None
    if fl and fl["d"]:
        p = fl["p"]["FII"]
        ratio = [l / (l + s) for l, s in zip(p["fil"], p["fis"])]
        fii = {"date": fl["d"][-1], "long_pct": round(ratio[-1] * 100, 1), "chg5": round((ratio[-1] - ratio[-6]) * 100, 1) if len(ratio) > 5 else None,
               "net": p["fil"][-1] - p["fis"][-1]}
    news = jload(DATA / "news.json", {})
    tone = news.get("daily", [])[-1] if news.get("daily") else None
    volfc = jload(OUT / "volfc.json", {}).get("idx", {}).get("NIFTY50")
    cw = jload(OUT / "credit_watch.json", {"rows": []})["rows"]
    out = {
        "date": last, "built": IST.strftime("%Y-%m-%dT%H:%M+05:30"),
        "nifty": {"close": r2(c[-1]), "ret": r2(r[-1] * 100, 2), "ret5": r2((c[-1] / c[-6] - 1) * 100, 2), "ret21": r2((c[-1] / c[-22] - 1) * 100, 2),
                  "dd52": r2((c[-1] / c[-252:].max() - 1) * 100, 2)},
        "var": {"hs99": r2(var99 * 100, 2), "hs_es99": r2(es99 * 100, 2), "fhs99": r2(fvar * 100, 2), "fhs_es99": r2(fes * 100, 2),
                "breaches250": int((r[-250:] < -np.array([-np.quantile(r[i - 500:i], 0.01) for i in range(len(r) - 250, len(r))])).sum())},
        "vol": {"vix": r2(vx[-1]), "vix_chg": r2(vx[-1] - vx[-2]), "vix_pct": r2(pctile(vx[-252:], vx[-1]), 0), "rv20": r2(rv20), "rv20_pct": r2(pctile(rv_hist, rv20), 0),
                "atm_iv": s_last[5] if s_last else None, "iv_pct": r2(pctile(ivs[-250:], s_last[5]), 0) if s_last and s_last[5] else None,
                "fc_next": volfc["next"] if volfc else None},
        "opt": {"pcr": s_last[3] if s_last else None, "maxpain": s_last[4] if s_last else None, "spot": s_last[2] if s_last else None},
        "breadth": {"adv": adv, "dec": dec, "date": cm.get("date")},
        "gainers": [[t, n, r2(x * 100, 2)] for t, n, x, _ in mv[::-1][:5]], "losers": [[t, n, r2(x * 100, 2)] for t, n, x, _ in mv[:5]],
        "sectors": [[n, r2(x * 100, 2), k] for n, x, k in sect],
        "fii": fii, "tone": tone,
        "credit_flags": [[x["s"], x["n"], x["pd"], x["ratio6m"]] for x in cw if x["flag_up"] or x["flag_hi"]][:8],
    }
    # plain-English highlights, each rule tied to a number above
    hl = []
    v = out["vol"]
    if v["vix_pct"] is not None:
        hl.append(f"India VIX is {v['vix']}, higher than on {v['vix_pct']:.0f}% of days in the past year." if v["vix_pct"] >= 50
                  else f"India VIX is {v['vix']}, lower than on {100 - v['vix_pct']:.0f}% of days in the past year.")
    if v["atm_iv"] and v["rv20"]:
        gap = v["atm_iv"] - v["rv20"]
        hl.append(f"NIFTY options price {v['atm_iv']:.1f}% volatility against {v['rv20']:.1f}% actually realised over 20 days, "
                  + ("so options look expensive relative to recent moves." if gap > 2 else "so options look cheap relative to recent moves." if gap < -2 else "roughly in line."))
    hl.append(f"A 1-in-100 bad day for NIFTY is about {out['var']['fhs99']}% today (filtered historical simulation), "
              f"against {out['var']['hs99']}% from plain history.")
    if adv + dec:
        hl.append(f"Breadth: {adv} shares rose and {dec} fell ({adv / (adv + dec) * 100:.0f}% advancing).")
    if fii:
        hl.append(f"FIIs hold {fii['long_pct']}% of their index futures positions long" + (f", {'+' if fii['chg5'] >= 0 else ''}{fii['chg5']} points in a week." if fii["chg5"] is not None else "."))
    if out["credit_flags"]:
        hl.append(f"{len(out['credit_flags'])} companies in the credit watchlist trip an early-warning rule.")
    out["highlights"] = hl
    out["regime"] = "Stressed" if (v["vix_pct"] or 0) >= 85 else "Calm" if (v["vix_pct"] or 100) <= 30 else "Normal"
    dump(OUT / "brief.json", out)
    print(f"  brief {last}: {len(hl)} highlights, regime {out['regime']}")


US_LIST = {
    "SPY": ("SPDR S&P 500 ETF", "ETF"), "QQQ": ("Invesco Nasdaq-100 ETF", "ETF"), "DIA": ("SPDR Dow Jones ETF", "ETF"), "IWM": ("iShares Russell 2000 ETF", "ETF"),
    "GLD": ("SPDR Gold Shares", "ETF"), "TLT": ("iShares 20+ Year Treasury ETF", "ETF"),
    "AAPL": ("Apple", "Technology"), "MSFT": ("Microsoft", "Technology"), "NVDA": ("Nvidia", "Technology"), "AVGO": ("Broadcom", "Technology"),
    "ORCL": ("Oracle", "Technology"), "AMD": ("Advanced Micro Devices", "Technology"), "ADBE": ("Adobe", "Technology"), "CRM": ("Salesforce", "Technology"),
    "INTC": ("Intel", "Technology"), "CSCO": ("Cisco", "Technology"), "GOOGL": ("Alphabet", "Communication"), "META": ("Meta Platforms", "Communication"),
    "NFLX": ("Netflix", "Communication"), "DIS": ("Walt Disney", "Communication"), "AMZN": ("Amazon", "Consumer"), "TSLA": ("Tesla", "Consumer"),
    "HD": ("Home Depot", "Consumer"), "MCD": ("McDonald's", "Consumer"), "NKE": ("Nike", "Consumer"), "COST": ("Costco", "Consumer staples"),
    "WMT": ("Walmart", "Consumer staples"), "PG": ("Procter & Gamble", "Consumer staples"), "KO": ("Coca-Cola", "Consumer staples"), "PEP": ("PepsiCo", "Consumer staples"),
    "JPM": ("JPMorgan Chase", "Financials"), "BAC": ("Bank of America", "Financials"), "GS": ("Goldman Sachs", "Financials"), "MS": ("Morgan Stanley", "Financials"),
    "V": ("Visa", "Financials"), "MA": ("Mastercard", "Financials"), "BRK-B": ("Berkshire Hathaway", "Financials"),
    "UNH": ("UnitedHealth", "Healthcare"), "LLY": ("Eli Lilly", "Healthcare"), "JNJ": ("Johnson & Johnson", "Healthcare"), "MRK": ("Merck", "Healthcare"), "ABBV": ("AbbVie", "Healthcare"),
    "XOM": ("Exxon Mobil", "Energy"), "CVX": ("Chevron", "Energy"), "CAT": ("Caterpillar", "Industrials"), "BA": ("Boeing", "Industrials"),
}


def build_us():
    """Daily closes of US large caps and ETFs for the paper trading platform (public/data/us/)."""
    import yfinance as yf
    out = OUT.parent / "us"; (out / "px").mkdir(parents=True, exist_ok=True)
    raw = yf.download(list(US_LIST), start="2022-01-01", auto_adjust=False, progress=False, group_by="ticker", threads=True)
    # drop a bar that is still forming (US close is 1:30 or 2:30 am IST)
    now_ny = pd.Timestamp.now(tz="America/New_York")
    cutoff = (now_ny if now_ny.hour >= 17 else now_ny - pd.Timedelta(days=1)).normalize().tz_localize(None)
    raw = raw[raw.index <= cutoff]
    spy = raw["SPY"]["Close"].dropna()
    cal = [d.strftime("%Y-%m-%d") for d in spy.index]
    try:
        old = json.loads((out / "index.json").read_text())["date"]
    except Exception:
        old = None
    if old and cal[-1] < old:
        raise RuntimeError(f"Yahoo US data only to {cal[-1]}, older than {old}")
    rows = []
    for t, (n, sec) in US_LIST.items():
        try:
            df = raw[t].reindex(spy.index)
        except KeyError:
            continue
        c = df["Close"]; a = df["Adj Close"]
        if c.dropna().empty:
            continue
        dump(out / "px" / f"{t}.json", {"t": t, "c": [r2(x) if pd.notna(x) else None for x in c], "a": [round(float(x), 4) if pd.notna(x) else None for x in a]})
        cc = c.dropna()
        rows.append({"t": t, "n": n, "s": sec, "c": r2(cc.iloc[-1]), "p": r2(cc.iloc[-2]), "y": r2(cc.iloc[-253]) if len(cc) > 253 else None})
    dump(out / "cal.json", cal)
    dump(out / "index.json", {"date": cal[-1], "built": date.today().isoformat(), "rows": rows})
    print(f"  US: {len(rows)} symbols to {cal[-1]}")


def build_algo():
    """Algo Trader backtest and live paper books (scripts/build_algo.py), run after the credit watch it uses."""
    import subprocess
    try:
        import sklearn  # noqa: F401
    except ImportError:
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "scikit-learn"], check=True)
    subprocess.run([sys.executable, "-X", "utf8", str(Path(__file__).resolve().parent / "build_algo.py")], check=True)


# ---------------------------------------------------------------- strategy lab prices (part "lab")
def build_lab():
    """Adjusted daily closes of the NIFTY 100 stocks, NIFTYBEES, the NIFTY 50 and gold for the Strategy lab
    (src/lib/strat.js backtests in the browser). Prices keep 5 significant figures; missing days are null."""
    cal = jload(PORTAL / "cal.json")
    uni = jload(PORTAL / "universe.json")["series"]
    stocks = [u for u in uni if u["g"] == "NIFTY 100"]
    extra = {"NIFTYBEES": "NIFTY 50 ETF", "NIFTY50": "NIFTY 50", "GOLDBEES": "Gold ETF"}
    def series(t):
        r = jload(PORTAL / "px" / f"{t}.json")
        if not r:
            return None
        a = r.get("a") or r["c"]
        out = [None] * len(cal)
        for i, v in enumerate(a):
            j = r["s"] + i
            if j < len(cal) and v is not None and v == v and v > 0:
                out[j] = float(f"{v:.5g}")
        return out
    px_s = {}
    for u in stocks:
        v = series(u["t"])
        if v and sum(x is not None for x in v) > 260:
            px_s[u["t"]] = v
    ex = {t: series(t) for t in extra}
    out = {"d": cal, "t": list(px_s), "n": [next(u["n"] for u in stocks if u["t"] == t) for t in px_s],
           "sec": [next(u.get("s") or "" for u in stocks if u["t"] == t) for t in px_s],
           "a": list(px_s.values()), "x": {k: v for k, v in ex.items() if v}, "xn": extra}
    (OUT / "algo").mkdir(parents=True, exist_ok=True)
    (OUT / "algo" / "lab.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print("lab stocks", len(px_s), "days", len(cal))


# ---------------------------------------------------------------- technical scanner (part "ta")
# Same definitions as src/lib/ta.js: averages seeded with a simple average, Wilder smoothing for RSI, ATR and ADX.
def _expo(x, n, alpha):
    x = np.asarray(x, float)
    out = np.full(len(x), np.nan)
    f = np.flatnonzero(np.isfinite(x))
    if not len(f) or f[0] + n > len(x):
        return out
    f = f[0]
    e = x[f:f + n].mean()
    out[f + n - 1] = e
    for i in range(f + n, len(x)):
        if np.isfinite(x[i]):
            e = alpha * x[i] + (1 - alpha) * e
        out[i] = e
    return out


def _ema(x, n):
    return _expo(x, n, 2 / (n + 1))


def _rma(x, n):
    return _expo(x, n, 1 / n)


def _tr(h, l, c):
    pc = np.r_[np.nan, c[:-1]]
    tr = np.nanmax(np.vstack([h - l, np.abs(h - pc), np.abs(l - pc)]), axis=0)
    tr[0] = h[0] - l[0]
    return tr


def ta_bars(t):
    r = jload(PORTAL / "px" / f"{t}.json")
    cal = jload(PORTAL / "cal.json")
    n = len(r["c"])
    df = pd.DataFrame({k: r.get(k) or [None] * n for k in ["o", "h", "l", "c", "a", "v"]}, index=cal[int(r["s"]):int(r["s"]) + n]).astype(float)
    df = df[df.c.notna() & df.a.notna() & (df.c > 0)]
    f = df.a / df.c
    out = pd.DataFrame(index=df.index)
    out["c"] = df.a
    out["o"] = df.o.fillna(df.c) * f
    out["h"] = np.maximum(df.h.fillna(df.c) * f, df.a)
    out["l"] = np.minimum(df.l.fillna(df.c) * f, df.a)
    out["v"] = df.v / f
    return out


def ta_one(df):
    c, h, l, v = df.c.values, df.h.values, df.l.values, df.v.values
    n = len(c)
    if n < 260:
        return None
    s = pd.Series(c)
    s20, s50, s200 = (s.rolling(k).mean().values for k in (20, 50, 200))
    d = np.r_[np.nan, np.diff(c)]
    ag, al = _rma(np.clip(d, 0, None), 14), _rma(np.clip(-d, 0, None), 14)
    rsi = np.where(al == 0, 100, 100 - 100 / (1 + ag / np.where(al == 0, np.nan, al)))
    m = _ema(c, 12) - _ema(c, 26)
    sg = _ema(m, 9)
    mid = s.rolling(20).mean().values
    sd = s.rolling(20).std(ddof=0).values
    bw = 4 * sd / mid
    tr = _tr(h, l, c)
    atr = _rma(tr, 14)
    up, dn = np.r_[0, np.diff(h)], np.r_[0, -np.diff(l)]
    pdm, mdm = np.where((up > dn) & (up > 0), up, 0.0), np.where((dn > up) & (dn > 0), dn, 0.0)
    trs = _rma(tr, 14)
    pdi, mdi = 100 * _rma(pdm, 14) / trs, 100 * _rma(mdm, 14) / trs
    adx = _rma(100 * np.abs(pdi - mdi) / (pdi + mdi), 14)

    def last_cross(a, b, look):
        for i in range(n - 1, max(n - 1 - look, 1), -1):
            if a[i - 1] <= b[i - 1] and a[i] > b[i]:
                return n - 1 - i, 1
            if a[i - 1] >= b[i - 1] and a[i] < b[i]:
                return n - 1 - i, -1
        return None, 0

    gc_days, gc_dir = last_cross(s50, s200, 250)
    mc_days, mc_dir = last_cross(m, sg, 60)
    cmax = s.rolling(252).max().values
    cmin = s.rolling(252).min().values
    hi5 = any(c[i] >= cmax[i] for i in range(n - 5, n))
    lo5 = any(c[i] <= cmin[i] for i in range(n - 5, n))
    hh20, ll20 = h[-21:-1].max(), l[-21:-1].min()
    bwr = bw[-252:]
    bwp = float((bwr[np.isfinite(bwr)] < bw[-1]).mean() * 100)
    vol_ok = np.isfinite(v[-21:]).all() and np.nanmean(v[-21:-1]) > 0
    vr = float(v[-1] / np.nanmean(v[-21:-1])) if vol_ok else None
    x = c[-1]
    conds = [x > s20[-1], x > s50[-1], x > s200[-1], s50[-1] > s200[-1], m[-1] > sg[-1], rsi[-1] > 50, pdi[-1] > mdi[-1], c[-1] / c[-127] - 1 > 0]
    trend = "up" if x > s50[-1] > s200[-1] else "down" if x < s50[-1] < s200[-1] else "mixed"
    setups = []
    if gc_days is not None and gc_days <= 10:
        setups.append("gc" if gc_dir > 0 else "dc")
    if mc_days is not None and mc_days <= 3:
        setups.append("macd_up" if mc_dir > 0 else "macd_dn")
    if rsi[-1] < 30:
        setups.append("rsi_os")
    if rsi[-1] > 70:
        setups.append("rsi_ob")
    if hi5:
        setups.append("hi52")
    if lo5:
        setups.append("lo52")
    if bwp <= 10:
        setups.append("squeeze")
    if vr is not None and vr >= 2:
        setups.append("vol")
    if x > hh20:
        setups.append("brk")
    if x < ll20:
        setups.append("brkdn")
    r = lambda k: round(float(c[-1] / c[-1 - k] - 1), 4)
    return {
        "d": df.index[-1], "c": round(float(x), 2), "ch1": r(1), "r1m": r(21), "r3m": r(63), "r6m": r(126), "r1y": r(252),
        "mom": round(float(c[-22] / c[-253] - 1), 4),
        "d20": round(float(x / s20[-1] - 1), 4), "d50": round(float(x / s50[-1] - 1), 4), "d200": round(float(x / s200[-1] - 1), 4),
        "rsi": round(float(rsi[-1]), 1), "hist": round(float(m[-1] - sg[-1]), 3), "mcd": mc_days, "mcs": mc_dir, "gcd": gc_days, "gcs": gc_dir,
        "pb": round(float((x - (mid[-1] - 2 * sd[-1])) / (4 * sd[-1])), 3) if sd[-1] else 0.5, "bwp": round(bwp, 1),
        "atrp": round(float(atr[-1] / x), 4), "adx": round(float(adx[-1]), 1), "dip": bool(pdi[-1] > mdi[-1]),
        "h52": round(float(x / h[-252:].max() - 1), 4), "l52": round(float(x / l[-252:].min() - 1), 4),
        "vr": round(vr, 2) if vr is not None else None, "trend": trend, "tally": int(sum(bool(q) for q in conds)), "setups": setups,
        "spark": [round(float(q), 2) for q in c[-60:]],
    }


def build_ta():
    uni = jload(PORTAL / "universe.json")["series"]
    rows, closes = [], {}
    for u in uni:
        if u["t"] == "USDINR":
            continue
        try:
            df = ta_bars(u["t"])
            one = ta_one(df)
        except Exception as e:
            print("ta skip", u["t"], e)
            continue
        if not one:
            continue
        rows.append({"t": u["t"], "n": u["n"], "g": u["g"], "s": u["s"], **one})
        if u["g"] == "NIFTY 100":
            closes[u["t"]] = df.c
    # momentum rank across every listed company (NIFTY 500); breadth stays on the NIFTY 100
    stocks = [r for r in rows if r["g"] in ("NIFTY 100", "NIFTY 500")]
    moms = sorted(r["mom"] for r in stocks)
    for r in stocks:
        r["mrank"] = round(100 * sum(m <= r["mom"] for m in moms) / len(moms))
    # breadth: share of NIFTY 100 stocks above their 50- and 200-day averages, last three years
    P = pd.DataFrame(closes).sort_index()
    a200 = (P > P.rolling(200).mean()).where(P.rolling(200).mean().notna())
    a50 = (P > P.rolling(50).mean()).where(P.rolling(50).mean().notna())
    hist = pd.DataFrame({"a200": a200.mean(axis=1) * 100, "a50": a50.mean(axis=1) * 100}).dropna().iloc[-750:]
    last = max(r["d"] for r in stocks if r["g"] == "NIFTY 100")
    today = [r for r in stocks if r["d"] == last and r["g"] == "NIFTY 100"]
    breadth = {
        "date": last, "n": len(today),
        "a200": round(100 * np.mean([r["d200"] > 0 for r in today]), 1), "a50": round(100 * np.mean([r["d50"] > 0 for r in today]), 1),
        "adv": sum(r["ch1"] > 0 for r in today), "dec": sum(r["ch1"] < 0 for r in today),
        "hi52": sum("hi52" in r["setups"] for r in today), "lo52": sum("lo52" in r["setups"] for r in today),
        "rsi_med": round(float(np.median([r["rsi"] for r in today])), 1),
        "up": sum(r["trend"] == "up" for r in today), "down": sum(r["trend"] == "down" for r in today),
        "hist": {"d": list(hist.index), "a200": [round(float(q), 1) for q in hist.a200], "a50": [round(float(q), 1) for q in hist.a50]},
    }
    out = {"built": IST.isoformat(timespec="minutes"), "date": last, "breadth": breadth, "rows": rows,
           "note": "Prices adjusted for splits, bonuses and dividends. NIFTY 100 is today's list, so breadth history leaves out companies that dropped out."}
    (OUT / "ta_scan.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print("ta rows", len(rows), "breadth", breadth["a200"], breadth["a50"])


# ---------------------------------------------------------------- company fundamentals (part "fund")
# Only ratios that do not depend on the reporting currency are kept: some Indian companies (Infosys, for one)
# report revenue and EBITDA in US dollars on Yahoo while prices are in rupees, which breaks amounts and EV/EBITDA.
FUND_KEYS = {"marketCap": "mcap", "trailingPE": "pe", "forwardPE": "fpe", "priceToBook": "pb", "returnOnEquity": "roe", "returnOnAssets": "roa",
             "operatingMargins": "opm", "profitMargins": "npm", "revenueGrowth": "revg", "earningsGrowth": "epsg", "debtToEquity": "de",
             "dividendYield": "dy", "heldPercentInsiders": "insiders", "heldPercentInstitutions": "inst", "trailingEps": "eps", "bookValue": "bv",
             "fullTimeEmployees": "emp", "industry": "ind", "website": "web"}


def build_fund():
    import time
    import yfinance as yf
    uni = [u for u in jload(PORTAL / "universe.json")["series"] if u["g"] in ("NIFTY 100", "NIFTY 500")]
    old = jload(OUT / "fund.json", {"rows": {}})["rows"]
    rows = {}
    for u in uni:
        try:
            info = yf.Ticker(u["t"] + ".NS").info
        except Exception as e:
            print("fund skip", u["t"], e)
            continue
        r = {}
        for k, short in FUND_KEYS.items():
            v = info.get(k)
            if isinstance(v, (int, float)) and not math.isfinite(v):
                v = None
            r[short] = v
        if r.get("de") is not None:
            r["de"] = round(r["de"] / 100, 3)  # Yahoo gives debt to equity in per cent
        if r.get("dy") is not None:
            r["dy"] = round(r["dy"] / 100, 5)  # Yahoo now gives dividend yield in per cent
        if r.get("mcap"):
            r["mcap"] = round(r["mcap"] / 1e7)  # rupees crore
        # P/B should be close to P/E times ROE; Yahoo's book value is wrong for some companies, so drop a P/B that is off by more than 2 times
        if r.get("pb") and r.get("pe") and r.get("roe") and r["roe"] > 0 and abs(math.log(r["pb"] / (r["pe"] * r["roe"]))) > math.log(2):
            r["pb_bad"], r["pb"], r["bv"] = round(r["pb"], 3), None, None
        # dates: next results (Yahoo marks estimates), last dividend
        def day(k):
            v = info.get(k)
            return datetime.utcfromtimestamp(v).strftime("%Y-%m-%d") if isinstance(v, (int, float)) and v > 1e9 else None
        r["res"] = day("earningsTimestampStart") or day("earningsTimestamp")
        r["res_est"] = bool(info.get("isEarningsDateEstimate")) if r["res"] else None
        r["mrq"] = day("mostRecentQuarter")
        r["div_d"], r["div"], r["dps"] = day("lastDividendDate") or day("exDividendDate"), info.get("lastDividendValue"), info.get("dividendRate")
        summ = (info.get("longBusinessSummary") or "").strip()
        r["about"] = summ[:420].rsplit(". ", 1)[0] + "." if len(summ) > 420 else summ
        if r.get("pe") is None and r.get("mcap") is None:
            continue
        rows[u["t"]] = r
        time.sleep(0.25)
    if len(rows) < 0.5 * max(1, len(old)):
        print("fund: too few rows", len(rows), "keeping the last file")
        return
    out = {"built": IST.isoformat(timespec="minutes"), "source": "Yahoo Finance company data; ratios only, latest reported figures", "rows": rows}
    (OUT / "fund.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print("fund rows", len(rows))


# ---------------------------------------------------------------- liquidity measures (part "liq")
# Same formulas as src/lib/liq.js: Amihud (2002), Amivest, Roll (1984), Corwin-Schultz (2012), Abdi-Ranaldo (2017),
# zero-return days (Lesmond et al. 1999), Kyle lambda (Hasbrouck 2009 style), Pastor-Stambaugh (2003) gamma, turnover.
def _cs_pair(h0, l0, c0, h1, l1):
    if not all(x is not None and math.isfinite(x) and x > 0 for x in (h0, l0, c0, h1, l1)):
        return None
    if l1 > c0:
        d = l1 - c0; h1 -= d; l1 -= d
    elif h1 < c0:
        d = c0 - h1; h1 += d; l1 += d
    if not (h0 >= l0 and h1 >= l1 and l1 > 0):
        return None
    b = math.log(h0 / l0) ** 2 + math.log(h1 / l1) ** 2
    g = math.log(max(h0, h1) / min(l0, l1)) ** 2
    k = 3 - 2 * math.sqrt(2)
    al = (math.sqrt(2 * b) - math.sqrt(b)) / k - math.sqrt(g / k)
    return max(0.0, 2 * (math.exp(al) - 1) / (1 + math.exp(al)))


def _ok(x):
    return x is not None and math.isfinite(x) and x > 0


def liq_measures(r, mkt, win=250):
    n = len(r["c"]); s0 = r["s"]; o = max(1, n - win)
    A, C, H, L, Vv = r["a"], r["c"], r["h"], r["l"], r["v"]
    rets, V, cs, ar2, absr, kx, ky, dates = [], [], [], [], [], [], [], []
    zr = zv = days = 0
    for t in range(o, n):
        if not (_ok(A[t - 1]) and _ok(A[t])):
            continue
        days += 1
        ret = A[t] / A[t - 1] - 1; vol = Vv[t] or 0; val = C[t] * vol if _ok(C[t]) else 0
        rets.append(ret); V.append(val); dates.append(s0 + t)
        zr += ret == 0; zv += not vol
        if val > 0:
            absr.append(abs(ret) / (val / 1e9)); kx.append(math.copysign(1, ret) * math.sqrt(val / 1e7) if ret else 0.0); ky.append(ret)
        c = _cs_pair(H[t - 1], L[t - 1], C[t - 1], H[t], L[t])
        if c is not None:
            cs.append(c)
        if t + 1 < n and all(_ok(x) for x in (H[t], L[t], C[t], H[t + 1], L[t + 1])):
            e0 = (math.log(H[t]) + math.log(L[t])) / 2; e1 = (math.log(H[t + 1]) + math.log(L[t + 1])) / 2; c0 = math.log(C[t])
            ar2.append(4 * (c0 - e0) * (c0 - e1))
    if days < 60:
        return None
    rr = np.array(rets); VV = np.array(V); tr = VV[VV > 0]; l60 = VV[-60:][VV[-60:] > 0]
    cov = float(np.sum((rr[1:] - rr.mean()) * (rr[:-1] - rr.mean())) / (len(rr) - 1))
    out = dict(days=days, adv=float(l60.mean() / 1e7) if len(l60) else 0.0, adv250=float(tr.mean() / 1e7) if len(tr) else 0.0,
               medv=float(np.sort(tr)[len(tr) // 2] / 1e7) if len(tr) else 0.0, cv=float(tr.std(ddof=1) / tr.mean()) if len(tr) > 1 else None,
               amihud=float(np.mean(absr) * 100) if absr else None,
               amivest=float(VV.sum() / 1e7 / (np.abs(rr).sum() * 100)) if np.abs(rr).sum() > 0 else None,
               roll=2 * math.sqrt(-cov) if cov < 0 else 0.0, cs=float(np.mean(cs)) if cs else None, csSd=float(np.std(cs, ddof=1)) if len(cs) > 1 else None,
               ar=math.sqrt(max(0.0, float(np.mean(ar2)))) if ar2 else None, zero=zr / days, zeroVol=zv / days, vol=float(rr.std(ddof=1)))
    out["kyle"] = float(np.polyfit(kx, ky, 1)[0]) if len(kx) > 30 else None
    # Pastor-Stambaugh gamma
    ma = lambda i: mkt["a"][i - mkt["s"]] if 0 <= i - mkt["s"] < len(mkt["a"]) else None
    ex = [x - (ma(d) / ma(d - 1) - 1) if _ok(ma(d)) and _ok(ma(d - 1)) else None for x, d in zip(rets, dates)]
    y, X = [], []
    for i in range(len(rets) - 1):
        if ex[i] is not None and ex[i + 1] is not None and dates[i + 1] == dates[i] + 1:
            y.append(ex[i + 1]); X.append([1.0, rets[i], math.copysign(1, ex[i]) * V[i] / 1e9 if ex[i] else 0.0])
    out["gamma"] = float(np.linalg.lstsq(np.array(X), np.array(y), rcond=None)[0][2]) if len(y) > 60 else None
    return out


def build_liq():
    uni = jload(PORTAL / "universe.json")["series"]
    cal = jload(PORTAL / "cal.json")
    fund = jload(OUT / "fund.json", {"rows": {}})["rows"]
    mkt = jload(PORTAL / "px" / "NIFTY50.json")
    rows = {}
    for u in uni:
        if u["g"] not in ("NIFTY 100", "NIFTY 500", "ETF") and u["t"] != "GOLDBEES":
            continue
        try:
            m = liq_measures(jload(PORTAL / "px" / f"{u['t']}.json"), mkt)
        except Exception as e:
            print("liq skip", u["t"], e); continue
        if not m or not m["adv"]:
            continue
        mc = (fund.get(u["t"]) or {}).get("mcap")
        m["turn"] = m["adv250"] * 250 / mc if mc else None
        m["g"] = "ETF" if u["t"] == "GOLDBEES" else u["g"]
        rows[u["t"]] = m
    # score: mean percentile of four ranks (traded value up, Amihud, Corwin-Schultz, Abdi-Ranaldo down)
    ids = list(rows)
    def prank(key, good_high):
        v = pd.Series({t: rows[t][key] for t in ids}, dtype=float)
        p = v.rank(pct=True)
        return p if good_high else 1 - p + 1 / len(v)
    parts = [prank("adv", True), prank("amihud", False), prank("cs", False), prank("ar", False)]
    score = pd.concat(parts, axis=1).mean(axis=1, skipna=True) * 100
    adv_rank = pd.Series({t: rows[t]["adv"] for t in ids}).rank(ascending=False)
    for t in ids:
        rows[t]["score"] = round(float(score[t]), 1)
        rows[t]["advRank"] = int(adv_rank[t])
    def rnd(x, k=6):
        return None if x is None or (isinstance(x, float) and not math.isfinite(x)) else float(f"{x:.{k}g}")
    for t in ids:
        rows[t] = {k: (rnd(v) if isinstance(v, float) else v) for k, v in rows[t].items()}
    med = {}
    for g in ("NIFTY 100", "NIFTY 500", "ETF"):
        a = [r for r in rows.values() if r["g"] == g]
        med[g] = {k: rnd(float(np.median([r[k] for r in a if r[k] is not None]))) for k in ("adv", "amihud", "cs", "ar", "roll", "zero", "score")} if a else {}
    out = {"built": IST.isoformat(timespec="minutes"), "date": cal[-1], "window": 250, "n": len(rows), "med": med, "rows": rows,
           "note": "Last 250 trading days of NSE daily prices and volumes (Yahoo Finance). Spreads are estimates from daily highs, lows and closes, not quoted bid-ask spreads."}
    (OUT / "liquidity.json").write_text(json.dumps(out, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print("liq rows", len(rows), "median NIFTY 100 ADV", med["NIFTY 100"].get("adv"))


def build_deliv(n_days=60):
    """Delivery: the share of each day's traded shares that buyers took into their demat accounts, from NSE's
    full bhavcopy (sec_bhavdata_full). High delivery means real buying or selling rather than same-day trading."""
    uni = json.loads((DATA / "portal" / "universe.json").read_text(encoding="utf-8"))["series"]
    want = {u["t"] for u in uni if u["g"] in ("NIFTY 100", "NIFTY 500", "ETF")}
    cal = json.loads((DATA / "portal" / "cal.json").read_text(encoding="utf-8"))
    days = [d for d in cal if d >= "2015-01-01"][-n_days:]
    got = []
    for ds in days:
        d = date.fromisoformat(ds)
        b = fetch(f"https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_{d:%d%m%Y}.csv", f"sbf_{d:%Y%m%d}.csv",
                  remember_missing=(date.today() - d).days > 3)
        if not b:
            continue
        df = pd.read_csv(io.BytesIO(b), skipinitialspace=True)
        df.columns = [c.strip() for c in df.columns]
        df = df[df.SERIES.astype(str).str.strip().isin(["EQ", "BE"])]
        df["SYMBOL"] = df.SYMBOL.astype(str).str.strip()
        df = df[df.SYMBOL.isin(want)]
        per = pd.to_numeric(df.DELIV_PER.astype(str).str.strip().replace("-", None), errors="coerce")
        got.append((ds, dict(zip(df.SYMBOL, per))))
    if not got:
        raise RuntimeError("no delivery files")
    rows = {}
    for t in sorted(want):
        v = [g.get(t) for _, g in got]
        if sum(x is not None and x == x for x in v) >= 5:
            rows[t] = [None if x is None or x != x else round(float(x), 1) for x in v]
    # the last session for each stock: price change, volume against its 20-day average, close
    last = {}
    for t in rows:
        f = DATA / "portal" / "px" / f"{t}.json"
        if not f.exists():
            continue
        r = json.loads(f.read_text(encoding="utf-8"))
        c, v = r.get("a") or r["c"], r.get("v") or []
        if len(c) < 22 or c[-1] is None or c[-2] is None or cal[r["s"] + len(c) - 1] != got[-1][0]:
            continue
        vv = [x for x in v[-21:-1] if x]
        last[t] = [round(c[-1] / c[-2] - 1, 5), round(v[-1] / (sum(vv) / len(vv)), 2) if vv and v[-1] else None, r["c"][-1]]
    dump(OUT / "deliv.json", {"built": datetime.now().isoformat(timespec="minutes"), "dates": [d for d, _ in got], "rows": rows, "last": last,
                              "note": "Delivery % = delivered quantity / traded quantity, NSE full bhavcopy."})
    print("deliv days", len(got), "stocks", len(rows))


def build_deals(keep_days=180):
    """Bulk and block deals: NSE publishes only the latest day's files, so each run adds them to a history kept
    in the data cache. Only NIFTY 500 stocks and the ETFs on FinZoid are published."""
    uni = json.loads((DATA / "portal" / "universe.json").read_text(encoding="utf-8"))["series"]
    want = {u["t"] for u in uni if u["g"] in ("NIFTY 100", "NIFTY 500", "ETF")}
    store_p = CACHE / "deals_store.json"
    store = json.loads(store_p.read_text(encoding="utf-8")) if store_p.exists() else {}
    got = 0
    for kind in ("bulk", "block"):
        try:
            r = requests.get(f"https://nsearchives.nseindia.com/content/equities/{kind}.csv", headers=UA, timeout=30)
            if r.status_code != 200 or not r.text.startswith("Date"):
                continue
        except requests.RequestException:
            continue
        df = pd.read_csv(io.StringIO(r.text))
        df.columns = [c.strip() for c in df.columns]
        for x in df.itertuples(index=False):
            d = datetime.strptime(str(x[0]).strip().title(), "%d-%b-%Y").date().isoformat()
            sym = str(x[1]).strip()
            row = [kind, sym, str(x[3]).strip(), "B" if str(x[4]).strip().upper().startswith("B") else "S", int(float(str(x[5]).replace(",", ""))), float(str(x[6]).replace(",", ""))]
            day = store.setdefault(d, [])
            if row not in day:
                day.append(row); got += 1
    cut = (date.today() - timedelta(days=keep_days)).isoformat()
    store = {d: v for d, v in store.items() if d >= cut}
    store_p.write_text(json.dumps(store, separators=(",", ":")), encoding="utf-8")
    rows = [[d, *x] for d in sorted(store) for x in store[d] if x[1] in want]
    dump(OUT / "deals.json", {"built": datetime.now().isoformat(timespec="minutes"), "days": sorted(store), "cols": ["date", "kind", "sym", "client", "side", "qty", "price"], "rows": rows,
                              "note": "NSE bulk deals (a client trading more than 0.5% of a company's shares in a day) and block deals (large single trades in the separate block-deal window)."})
    print("deals new", got, "days", len(store), "published rows", len(rows))


if __name__ == "__main__":
    parts = sys.argv[1:] or ["iv", "flows", "vol", "credit", "mf", "brief", "ta", "fund", "liq", "deliv", "deals", "climate", "algo", "lab", "us"]
    fns = {"lab": build_lab, "iv": build_iv, "flows": build_flows, "vol": build_vol, "credit": build_credit, "mf": build_mf, "brief": build_brief, "algo": build_algo, "us": build_us, "ta": build_ta, "fund": build_fund, "liq": build_liq, "deliv": build_deliv, "deals": build_deals, "climate": build_climate}
    failed = []
    for p in parts:
        print(p)
        try:
            fns[p]()
        except Exception as e:
            import traceback
            traceback.print_exc()
            failed.append(p)
    if failed:
        print("FAILED parts:", ", ".join(failed))
