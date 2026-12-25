"""FinZoid Algo Trader: a machine-learning stock selection system for the NIFTY 100 with risk management,
a walk-forward backtest, and two live paper-trading books (with and without the news-sentiment filter).

Run every weekday evening after build_portal.py and build_news.py:  python -X utf8 scripts/build_algo.py

Design (all decisions are made after the close and filled at the NEXT close, so nothing uses future data):
- Features per stock and day: momentum (5, 21, 63, 126 days, 12-1 months), volatility (21, 63 days and their ratio),
  RSI(14), distance from 52-week high, 50 and 200-day trend, daily range (ATR %), volume surprise, 63-day beta,
  1-day reversal; all as cross-sectional percentile ranks. Market features: NIFTY 5 and 21-day return, NIFTY
  volatility, India VIX level and 5-day change, breadth (share of stocks above their 50-day average).
- Label: does the stock beat the cross-sectional median over the next 5 days (close t+1 to close t+6)?
- Model: gradient-boosted trees (scikit-learn HistGradientBoosting), retrained every 126 trading days on an expanding
  window with a 6-day embargo (labels overlap, so the last 6 days before a test block are dropped from training).
- Portfolio: every 5 trading days hold the 10 stocks with the highest predicted probability. A holding is kept while it
  still ranks in the top 25 and weight changes under 2% are skipped, which cuts turnover and costs.
- Risk management: inverse-volatility weights, 15% cap per stock, 30% per sector, volatility target 15% a year,
  half exposure when NIFTY is below its 200-day average, half exposure while the book is more than 15% below its peak,
  stop-loss at 3 x ATR below the entry price, idle cash earns 6.5% a year.
- Costs: Indian delivery trades with a discount broker: STT 0.1% each side, stamp duty 0.015% on buys, exchange and
  SEBI fees with 18% GST, plus 0.05% slippage each side: 0.17% per side on average.
- Live: news sentiment (FinBERT scores from build_news.py) cannot be backtested yet because the archive starts in
  Nov 2026, so it is used only in the live book as a risk filter: skip stocks with clearly negative news in the last
  3 days and nudge the ranking by recent sentiment. A second live book ignores news, so the effect is measured live.
"""
import json, sys, math, os
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import roc_auc_score

ROOT = Path(__file__).resolve().parent.parent
PX = ROOT / "public" / "data" / "portal"
OUT = ROOT / "public" / "data" / "insights" / "algo"
STATE = ROOT / ".cache-nse" / "algo_state.json"   # private: kept in the Actions cache, never published
OUT.mkdir(parents=True, exist_ok=True)
STATE.parent.mkdir(parents=True, exist_ok=True)

TOPK, REB, H = 10, 5, 5           # holdings, rebalance every 5 days, 5-day label
BUFFER, MINTRADE = 25, 0.02        # keep a holding while it ranks in the top 25; skip weight changes under 2%
CAP, SECCAP, VOLT = 0.15, 0.30, 0.15
COST = 0.0017                      # per side
RF = 0.065
START_CASH = 1_000_000.0
DELAY = 5                          # trading days before an open position is shown publicly


def r4(x):
    return None if x is None or not np.isfinite(x) else round(float(x), 4)


def dump(p, obj):
    p.write_text(json.dumps(obj, separators=(",", ":")), encoding="utf-8")


# ------------------------------------------------------------------ data
cal = json.loads((PX / "cal.json").read_text())
uni = json.loads((PX / "universe.json").read_text())["series"]
stocks = [u for u in uni if u["g"] == "NIFTY 100"]
SECTOR = {u["t"]: u["s"] for u in stocks}
NAME = {u["t"]: u["n"] for u in stocks}
idx = pd.to_datetime(cal)


def frame(t):
    r = json.loads((PX / "px" / f"{t}.json").read_text())
    s, n = r["s"], len(r["c"])
    df = pd.DataFrame({k: r.get(k) for k in "ohlcav" if r.get(k) is not None}, index=idx[s:s + n]).astype(float)
    if "a" in df:
        adj = (df["a"] / df["c"]).ffill().fillna(1.0)
        for k in "ohlc":
            if k in df:
                df[k] = df[k] * adj
    return df.reindex(idx)


print("loading prices")
F = {t: frame(t) for t in SECTOR}
A = pd.DataFrame({t: F[t]["c"] for t in F})
Hh = pd.DataFrame({t: F[t]["h"] for t in F})
Ll = pd.DataFrame({t: F[t]["l"] for t in F})
V = pd.DataFrame({t: F[t].get("v", pd.Series(index=idx, dtype=float)) for t in F})
nifty = frame("NIFTY50")["c"]
vix = frame("INDIAVIX")["c"] if (PX / "px" / "INDIAVIX.json").exists() else pd.Series(np.nan, index=idx)
R1 = A.pct_change(fill_method=None)
rm = nifty.pct_change(fill_method=None)

# ------------------------------------------------------------------ features
print("features")
def rank(df):
    return df.rank(axis=1, pct=True)

feat = {
    "mom5": A / A.shift(5) - 1, "mom21": A / A.shift(21) - 1, "mom63": A / A.shift(63) - 1, "mom126": A / A.shift(126) - 1,
    "mom12_1": A.shift(21) / A.shift(252) - 1,
    "vol21": R1.rolling(21).std(), "vol63": R1.rolling(63).std(),
    "hi52": A / A.rolling(252).max() - 1, "ma50": A / A.rolling(50).mean() - 1, "ma200": A / A.rolling(200).mean() - 1,
    "atr": ((Hh - Ll) / A).rolling(14).mean(), "rev1": R1,
}
feat["vratio"] = feat["vol21"] / feat["vol63"]
g = R1.clip(lower=0).rolling(14).mean(); lo = (-R1.clip(upper=0)).rolling(14).mean()
feat["rsi"] = g / (g + lo)
lv = np.log(V.where(V > 0))
feat["volz"] = (lv - lv.rolling(63).mean()) / lv.rolling(63).std()
cov = R1.rolling(63).cov(rm) if False else R1.apply(lambda s: s.rolling(63).cov(rm))
feat["beta"] = cov.div(rm.rolling(63).var(), axis=0)
X_stock = {k: rank(v) for k, v in feat.items()}
mkt = pd.DataFrame({
    "m_ret5": nifty / nifty.shift(5) - 1, "m_ret21": nifty / nifty.shift(21) - 1,
    "m_vol21": rm.rolling(21).std() * math.sqrt(252), "vix": vix, "vix_ch5": vix / vix.shift(5) - 1,
    "breadth": (A > A.rolling(50).mean()).where(A.notna()).mean(axis=1),
})
fwd = A.shift(-(H + 1)) / A.shift(-1) - 1
fwd_ex = fwd.sub(fwd.median(axis=1), axis=0)
names = list(X_stock) + list(mkt.columns)

# long table: one row per (date, stock)
long = pd.concat({k: v.stack(future_stack=True) for k, v in X_stock.items()}, axis=1)
long.index.names = ["d", "t"]
mk = mkt.reindex(long.index.get_level_values("d"))
mk.index = long.index
long = pd.concat([long, mk], axis=1)
long["y"] = (fwd_ex.stack(future_stack=True) > 0).astype(float).where(fwd_ex.stack(future_stack=True).notna())
long["fx"] = fwd_ex.stack(future_stack=True)
long = long[A.stack(future_stack=True).notna().reindex(long.index, fill_value=False)]
long = long.dropna(subset=["mom12_1", "ma200", "vol63"])
long = long.astype("float32")
dates = long.index.get_level_values("d").unique().sort_values()
print(f"  {len(long):,} stock-days, {len(dates)} dates from {dates[0].date()} to {dates[-1].date()}")

# ------------------------------------------------------------------ walk-forward model
def model():
    return HistGradientBoostingClassifier(max_iter=150, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=300,
                                          l2_regularization=1.0, random_state=7)

print("walk-forward")
first_test = dates[dates >= pd.Timestamp("2018-01-01")][0]
starts = list(range(list(dates).index(first_test), len(dates), 126))
prob = np.full(len(long), np.nan)
folds = []
dl = long.index.get_level_values("d")
teall = np.asarray
for k, si in enumerate(starts):
    b = dates[si]; e = dates[min(si + 126, len(dates)) - 1]
    cut = dates[max(0, si - (H + 1))]
    tr = long[(dl < cut) & long["y"].notna()]
    te_mask = (dl >= b) & (dl <= e)
    te = long[te_mask]
    m = model().fit(tr[names].values, tr["y"].values)
    p = m.predict_proba(te[names].values)[:, 1]
    prob[np.asarray(te_mask)] = p
    lab = te["y"].notna().values
    auc = roc_auc_score(te["y"].values[lab], p[lab]) if lab.sum() > 100 and len(set(te["y"].values[lab])) > 1 else None
    ics = pd.DataFrame({"p": p, "fx": te["fx"].values, "d": te.index.get_level_values("d")}).dropna().groupby("d").apply(
        lambda x: x["p"].rank().corr(x["fx"].rank()) if len(x) > 20 else np.nan, include_groups=False)
    folds.append({"from": str(b.date()), "to": str(e.date()), "n_train": int(len(tr)), "auc": r4(auc), "ic": r4(ics.mean())})
    print(f"  fold {k + 1}/{len(starts)} {b.date()}..{e.date()} train {len(tr):,} AUC {auc and round(auc, 3)} IC {round(ics.mean(), 4)}")
last_model = m

# permutation importance on the last finished fold (drop in AUC when one feature is shuffled)
imp = []
te = long[(dl >= dates[starts[-2]]) & (dl < dates[starts[-1]]) & long["y"].notna()] if len(starts) > 1 else long[long["y"].notna()].tail(20000)
if len(te) > 2000:
    rng = np.random.default_rng(1)
    Xte = te[names].values.copy(); yte = te["y"].values
    mprev = model().fit(long[(dl < dates[max(0, starts[-2] - (H + 1))]) & long["y"].notna()][names].values,
                        long[(dl < dates[max(0, starts[-2] - (H + 1))]) & long["y"].notna()]["y"].values)
    base = roc_auc_score(yte, mprev.predict_proba(Xte)[:, 1])
    for j, nm in enumerate(names):
        Xp = Xte.copy(); Xp[:, j] = rng.permutation(Xp[:, j])
        imp.append([nm, r4(base - roc_auc_score(yte, mprev.predict_proba(Xp)[:, 1]))])
    imp.sort(key=lambda x: -(x[1] or 0))

# predictions for the newest dates (no label yet) come from a model trained on everything labelled
lab_all = long[long["y"].notna()]
final = model().fit(lab_all[names].values, lab_all["y"].values)
nmask = np.asarray(long["y"].isna() & (dl > lab_all.index.get_level_values("d").max()))
if nmask.any():
    prob[nmask] = final.predict_proba(long[nmask][names].values)[:, 1]
P = pd.Series(prob, index=long.index).unstack("t").reindex(columns=A.columns)

# ------------------------------------------------------------------ public model scores (Portfolio Lab, Stock Desk)
# Scores are published DELAY trading days late, the same delay as open positions, so they cannot be copied live.
# With them goes the out-of-sample record of the ranking: the average 5-day return against the median stock
# for each fifth of the ranking, from the walk-forward predictions only (2018 onwards).
def model_scores():
    scored = P.dropna(how="all")
    if len(scored) <= DELAY:
        return
    d = scored.index[-1 - DELAY]
    row = scored.loc[d].dropna()
    rk = row.rank(pct=True)
    oos = pd.DataFrame({"p": prob, "fx": long["fx"].values, "d": np.asarray(dl)}).dropna()
    oos = oos[oos.groupby("d")["p"].transform("size") >= 25]
    oos["q"] = oos.groupby("d")["p"].transform(lambda s: np.floor(s.rank(method="first", pct=True).clip(upper=0.9999) * 5)).astype(int)
    qs = []
    for q in range(5):
        x = oos[oos["q"] == q]["fx"]
        qs.append({"q": q + 1, "fx": r4(x.mean()), "hit": r4((x > 0).mean())})
    per = oos.groupby(["d", "q"])["fx"].mean().unstack("q")
    spread = (per[4] - per[0]).dropna().iloc[::H]   # one value every H days: the 5-day windows do not overlap
    ics = [f["ic"] for f in folds if f["ic"] is not None]
    dump(OUT / "scores.json", {
        "asof": str(d.date()), "newest": str(scored.index[-1].date()), "delay": DELAY, "horizon": H,
        "rows": {t: [r4(row[t]), r4(rk[t])] for t in row.index},
        "q": qs, "spread": {"mean": r4(spread.mean()), "t": r4(spread.mean() / (spread.std(ddof=1) / math.sqrt(len(spread)))), "n": int(len(spread))},
        "ic": r4(float(np.mean(ics))) if ics else None, "ic_pos": int(sum(1 for x in ics if x > 0)), "folds": len(ics),
        "from": str(oos["d"].min().date()),
    })
    # daily rank history up to the same delayed date, for the Portfolio Lab signal backtest (rank in per cent, 100 = best)
    hist = scored.loc[:d].iloc[-260:].rank(axis=1, pct=True)
    dump(OUT / "score_hist.json", {"asof": str(d.date()), "delay": DELAY, "dates": [str(x.date()) for x in hist.index],
                                   "rows": {t: [None if not np.isfinite(v) else int(round(v * 100)) for v in hist[t].values] for t in hist.columns if hist[t].notna().any()}})
    print(f"  scores as of {d.date()}: top-minus-bottom fifth {spread.mean():.4%} per {H} days, t {spread.mean() / (spread.std(ddof=1) / math.sqrt(len(spread))):.2f}")


model_scores()
if os.environ.get("ALGO_SCORES_ONLY"):
    sys.exit(0)

# ------------------------------------------------------------------ portfolio simulation
cov63 = None
def target_weights(d, scores, risk=True, equity_dd=0.0, excl=(), held=(), buffer=True):
    s = scores.dropna()
    s = s[[t for t in s.index if t not in excl]]
    if len(s) < TOPK:
        return {}, 0.0
    order = list(s.sort_values(ascending=False).index)
    keep = [t for t in order[:BUFFER] if t in held] if buffer else []
    pick = keep[:TOPK] + [t for t in order if t not in keep][:TOPK - len(keep[:TOPK])]
    if not risk:
        return {t: 1 / TOPK for t in pick}, 1.0
    vol = feat["vol63"].loc[d, pick].clip(lower=0.005)
    w = (1 / vol) / (1 / vol).sum()
    for _ in range(20):  # caps per stock and per sector
        w = w.clip(upper=CAP); w = w / w.sum()
        sec = pd.Series({t: SECTOR[t] for t in pick})
        sw = w.groupby(sec).sum()
        if (sw <= SECCAP + 1e-9).all() and (w <= CAP + 1e-9).all():
            break
        for sname, tot in sw.items():
            if tot > SECCAP:
                w[sec == sname] *= SECCAP / tot
        w = w / w.sum()
    i = A.index.get_loc(d)
    Rw = R1.iloc[max(0, i - 62): i + 1][pick].fillna(0)
    pvol = float(np.sqrt(w.values @ Rw.cov().values @ w.values) * math.sqrt(252))
    gross = min(1.0, VOLT / pvol) if pvol > 0 else 1.0
    if nifty.loc[d] < nifty.iloc[max(0, i - 199): i + 1].mean():
        gross *= 0.5
    if equity_dd < -0.15:
        gross *= 0.5
    return {t: float(w[t] * gross) for t in pick}, gross


def simulate(score_df, risk=True, start=None):
    days = [d for d in A.index if d >= start]
    W, eq, peak, pending, entry = {}, 1.0, 1.0, None, {}
    out_eq, out_g, turn, cost_tot, trades = [], [], 0.0, 0.0, 0
    for k, d in enumerate(days):
        i = A.index.get_loc(d)
        r = R1.loc[d]
        cash = 1 - sum(W.values())
        day = sum(w * (r[t] if np.isfinite(r[t]) else 0.0) for t, w in W.items()) + cash * RF / 252
        eq *= 1 + day
        if W:  # drift
            tot = 1 + day
            W = {t: w * (1 + (r[t] if np.isfinite(r[t]) else 0.0)) / tot for t, w in W.items()}
        if pending is not None:  # fill yesterday's decision at today's close
            tw = {t: (W[t] if t in W and abs(w - W[t]) < MINTRADE else w) for t, w in pending.items()}
            tv = sum(abs(tw.get(t, 0) - W.get(t, 0)) for t in set(tw) | set(W))
            eq *= 1 - tv * COST; cost_tot += tv * COST; turn += tv
            trades += sum(1 for t in set(tw) | set(W) if abs(tw.get(t, 0) - W.get(t, 0)) > 1e-6)
            for t in tw:
                if t not in W:
                    entry[t] = (A.loc[d, t], feat["atr"].loc[d, t])
            W = dict(tw); pending = None
        peak = max(peak, eq)
        if risk:  # stop-losses checked at the close, exits filled next close
            stops = [t for t in W if t in entry and np.isfinite(entry[t][1]) and A.loc[d, t] < entry[t][0] * (1 - 3 * entry[t][1])]
            if stops:
                pending = {t: w for t, w in W.items() if t not in stops}
                for t in stops:
                    entry.pop(t, None)
        if k % REB == 0:
            sc = score_df.loc[d] if d in score_df.index else pd.Series(dtype=float)
            tw, gross = target_weights(d, sc, risk, eq / peak - 1, held=set(W), buffer=risk)
            if tw:
                pending = tw
        out_eq.append(eq); out_g.append(sum(W.values()))
    yrs = len(days) / 252
    return days, out_eq, out_g, {"turnover_yr": turn / yrs, "cost_yr": cost_tot / yrs, "trades": trades}


def stats(eq, bench=None):
    e = np.array(eq); r = e[1:] / e[:-1] - 1
    yrs = len(r) / 252
    cagr = e[-1] ** (1 / yrs) - 1
    vol = r.std(ddof=1) * math.sqrt(252)
    sr = (r.mean() * 252 - RF) / vol
    dd = (e / np.maximum.accumulate(e) - 1).min()
    # probabilistic Sharpe ratio (Bailey and Lopez de Prado 2012): chance the true Sharpe is above 0
    srd = (r.mean() - RF / 252) / r.std(ddof=1)
    sk = pd.Series(r).skew(); ku = pd.Series(r).kurt() + 3
    psr = 0.5 * (1 + math.erf(srd * math.sqrt(len(r) - 1) / math.sqrt(max(1 - sk * srd + (ku - 1) / 4 * srd ** 2, 1e-9)) / math.sqrt(2)))
    out = {"cagr": r4(cagr), "vol": r4(vol), "sharpe": r4(sr), "mdd": r4(dd), "psr": r4(psr), "calmar": r4(cagr / -dd if dd < 0 else None)}
    if bench is not None:
        b = np.array(bench); rb = b[1:] / b[:-1] - 1
        c = np.cov(r, rb); beta = c[0, 1] / c[1, 1]
        a = (r.mean() - beta * rb.mean()) * 252
        res = r - beta * rb
        out.update({"beta": r4(beta), "alpha": r4(a), "alpha_t": r4((res.mean()) / (res.std(ddof=1) / math.sqrt(len(r)))),
                    "beat_wk": r4(np.mean([(e[i + 5] / e[i]) > (b[i + 5] / b[i]) for i in range(0, len(e) - 5, 5)]))})
    return out


print("backtests")
start = P.dropna(how="all").index[0]
mom = feat["mom12_1"]
books = {}
for nm, sc, risk in [("ML + risk management", P, True), ("ML only", P, False), ("Momentum 12-1 + risk management", mom, True)]:
    d, e, gr, extra = simulate(sc, risk, start)
    books[nm] = (d, e, gr, extra)
    print(f"  {nm}: end {e[-1]:.2f}")
days = books["ML + risk management"][0]
nb = (nifty.loc[days] / nifty.loc[days[0]]).values
ew = (1 + R1.loc[days].mean(axis=1).fillna(0)).cumprod().values
ew = ew / ew[0]
curves = {k: v[1] for k, v in books.items()}
curves["NIFTY 50"] = list(nb); curves["Equal-weight NIFTY 100"] = list(ew)
step = 3
bt = {
    "built": date.today().isoformat(), "from": str(days[0].date()), "to": str(days[-1].date()),
    "d": [str(x.date()) for x in days[::step]] + ([str(days[-1].date())] if (len(days) - 1) % step else []),
    "curves": {k: [r4(x) for x in (list(v)[::step] + ([list(v)[-1]] if (len(days) - 1) % step else []))] for k, v in curves.items()},
    "gross": [r4(x) for x in (books["ML + risk management"][2][::step] + ([books["ML + risk management"][2][-1]] if (len(days) - 1) % step else []))],
    "stats": {k: {**stats(v, nb), **(books[k][3] if k in books else {})} for k, v in curves.items()},
    "folds": folds, "importance": imp, "features": names,
    "years": {},
    "settings": {"topk": TOPK, "rebalance": REB, "horizon": H, "cap": CAP, "sector_cap": SECCAP, "vol_target": VOLT, "cost_side": COST, "rf": RF},
}
for k, v in curves.items():
    s = pd.Series(v, index=days)
    yr = s.groupby(s.index.year).last() / s.groupby(s.index.year).first().shift(1, fill_value=np.nan)
    first = s.groupby(s.index.year).first(); last = s.groupby(s.index.year).last()
    prev_last = last.shift(1); base = prev_last.fillna(first)
    bt["years"][k] = {str(y): r4(last[y] / base[y] - 1) for y in last.index}
dump(OUT / "backtest.json", bt)

# ------------------------------------------------------------------ live paper trading (two books)
def news_scores(d):
    try:
        items = json.loads((ROOT / "public" / "data" / "news.json").read_text(encoding="utf-8"))["items"]
    except Exception:
        return {}, set()
    d0 = (d - pd.Timedelta(days=5)).strftime("%Y-%m-%d"); d3 = (d - pd.Timedelta(days=3)).strftime("%Y-%m-%d")
    dd = (d + pd.Timedelta(days=1)).strftime("%Y-%m-%d")
    agg, bad = {}, {}
    for it in items:
        tm = it.get("time", "")[:10]
        if not (d0 <= tm < dd):
            continue
        for t in it.get("cos") or []:
            if t in SECTOR and it.get("s") is not None:
                agg.setdefault(t, []).append(it["s"])
                if tm >= d3 and it["s"] < -0.5 and len(it.get("cos") or []) <= 2:  # news about this company, not a whole sector
                    bad[t] = bad.get(t, 0) + 1
    avg = {t: float(np.mean(v)) for t, v in agg.items()}
    return avg, {t for t, n in bad.items() if n >= 2 and avg.get(t, 0) < -0.3}


def credit_flags():
    try:
        rows = json.loads((ROOT / "public" / "data" / "insights" / "credit_watch.json").read_text(encoding="utf-8"))["rows"]
        return {r["s"] for r in rows if r.get("flag_hi")}
    except Exception:
        return set()


def fresh_book():
    return {"cash": START_CASH, "pos": {}, "pending": None, "eq": [], "trades": [], "peak": START_CASH, "k": 0}


state = json.loads(STATE.read_text()) if STATE.exists() else None
last_day = P.dropna(how="all").index[-1]
if state is None:
    state = {"start": str(last_day.date()), "last": None, "books": {"with_news": fresh_book(), "no_news": fresh_book()}, "log": []}

todo = [d for d in A.index if d >= pd.Timestamp(state["start"]) and (state["last"] is None or d > pd.Timestamp(state["last"])) and d <= last_day]
for d in todo:
    sent, bad = news_scores(d)
    cflag = credit_flags()
    for bname, B in state["books"].items():
        px = A.loc[d]
        # 1) fill pending orders at today's close
        if B["pending"] is not None:
            tw = B["pending"]
            value = B["cash"] + sum(p["q"] * px[t] for t, p in B["pos"].items() if np.isfinite(px[t]))
            for t in list(B["pos"]):
                if t not in tw or tw[t] <= 0:
                    p = B["pos"].pop(t); proceeds = p["q"] * px[t]
                    B["cash"] += proceeds * (1 - COST)
                    B["trades"].append({"t": t, "in": p["d"], "out": str(d.date()), "pin": r4(p["px"]), "pout": r4(px[t]), "ret": r4(px[t] / p["px"] * (1 - COST) ** 2 - 1), "why": p.get("exit", "rebalance")})
            for t, w in tw.items():
                if not np.isfinite(px[t]) or w <= 0:
                    continue
                want = value * w; have = B["pos"].get(t, {}).get("q", 0) * px[t]
                dq = (want - have) / px[t]
                if abs(want - have) < value * 0.01:
                    continue
                if dq > 0:
                    cost = dq * px[t] * (1 + COST)
                    if cost > B["cash"]:
                        dq = B["cash"] / (px[t] * (1 + COST)); cost = B["cash"]
                    B["cash"] -= cost
                    if t in B["pos"]:
                        p = B["pos"][t]; p["px"] = (p["px"] * p["q"] + px[t] * dq) / (p["q"] + dq); p["q"] += dq
                    else:
                        B["pos"][t] = {"q": dq, "px": float(px[t]), "d": str(d.date()), "atr": r4(feat["atr"].loc[d, t])}
                else:
                    B["pos"][t]["q"] += dq; B["cash"] += -dq * px[t] * (1 - COST)
            B["pending"] = None
        # 2) mark to market
        value = B["cash"] * (1 + RF / 252) if B["eq"] else B["cash"]
        B["cash"] = value
        value += sum(p["q"] * px[t] for t, p in B["pos"].items() if np.isfinite(px[t]))
        B["peak"] = max(B["peak"], value)
        B["eq"].append([str(d.date()), round(value, 2), round(1 - B["cash"] / value, 4) if value else 0])
        # 3) stop-losses (filled at the next close)
        stops = [t for t, p in B["pos"].items() if p.get("atr") and px[t] < p["px"] * (1 - 3 * p["atr"])]
        if stops:
            cur = {t: p["q"] * px[t] / value for t, p in B["pos"].items()}
            for t in stops:
                B["pos"][t]["exit"] = "stop-loss"; cur.pop(t)
            B["pending"] = cur
        # 4) rebalance every 5 trading days
        if B["k"] % REB == 0:
            sc = P.loc[d].copy()
            excl = set(cflag)
            if bname == "with_news":
                excl |= bad
                sc = sc + pd.Series({t: 0.02 * v for t, v in sent.items()}).reindex(sc.index).fillna(0)
            tw, gross = target_weights(d, sc, True, value / B["peak"] - 1, excl, held=set(B["pos"]))
            if tw:
                B["pending"] = tw
                if bname == "with_news":
                    state["log"].append({"d": str(d.date()), "gross": r4(gross), "skipped_news": sorted(bad & set(P.loc[d].dropna().index)), "skipped_credit": sorted(cflag & set(SECTOR))})
        B["k"] += 1
    state["last"] = str(d.date())
STATE.write_text(json.dumps(state), encoding="utf-8")

# public view: open positions only after DELAY trading days, closed trades in full
cal_idx = {c: i for i, c in enumerate(cal)}
lastc = cal_idx.get(state["last"], len(cal) - 1) if state["last"] else len(cal) - 1
pub = {"start": state["start"], "last": state["last"], "delay": DELAY, "cash0": START_CASH, "books": {}, "log": state["log"][-20:]}
for bname, B in state["books"].items():
    shown = [{"t": t, "n": NAME.get(t, t), "sec": SECTOR.get(t), "in": p["d"], "pin": r4(p["px"])} for t, p in B["pos"].items() if lastc - cal_idx.get(p["d"], lastc) >= DELAY]
    hidden = sum(1 for t, p in B["pos"].items() if lastc - cal_idx.get(p["d"], lastc) < DELAY)
    pub["books"][bname] = {"eq": B["eq"], "trades": B["trades"][-200:], "open": shown, "hidden": hidden}
# NIFTY over the live period for comparison
live_days = [e[0] for e in state["books"]["no_news"]["eq"]]
pub["nifty"] = [[d, r4(nifty.loc[pd.Timestamp(d)])] for d in live_days]
pub["regime"] = {"nifty_above_200d": bool(nifty.loc[last_day] >= nifty.loc[:last_day].tail(200).mean()), "vix": r4(vix.loc[:last_day].dropna().iloc[-1]) if vix.loc[:last_day].notna().any() else None}
dump(OUT / "live.json", pub)
print("done", state["last"], {k: round(v["eq"][-1][1]) for k, v in state["books"].items()} if state["books"]["no_news"]["eq"] else "")
