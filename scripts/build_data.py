"""Build the JSON files the dashboard reads, from the original project folders.

The source folders are only read, never changed. Run from the finance-dashboard folder:

    python -X utf8 scripts/build_data.py

It writes compact JSON into public/data/. The site ships with these files already built,
so this script is only needed to refresh the data.
"""
import json, math, gzip
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parents[1]
FIN = HERE.parent
OUT = HERE / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)

RV = FIN / "4 research paper project" / "rough_vol_project"
RES = RV / "results" / "v6"
NSE = FIN / "4 research paper project" / "INTRADAY DATA NSE 2015 TO 2026"
CR = FIN / "credit-risk-india-v2" / "credit-risk-india"
PROJ = FIN / "PREP PDFs" / "1 Projects"


def clean(o):
    """Make numbers JSON safe and short."""
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, (np.floating, float)):
        if o is None or not math.isfinite(float(o)):
            return None
        x = float(o)
        if x == 0:
            return 0
        return float(f"{x:.6g}")
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.bool_):
        return bool(o)
    return o


def save(name, obj):
    p = OUT / name
    p.write_text(json.dumps(clean(obj), separators=(",", ":")), encoding="utf-8")
    print(f"{name:32s} {p.stat().st_size/1024:8.1f} KB")


def records(df):
    return {c: df[c].tolist() for c in df.columns}


# ------------------------------------------------------------------ volatility project
def yahoo_ohlc(path):
    d = pd.read_csv(path, skiprows=3, header=None, names=["date", "close", "high", "low", "open", "volume"])
    d = d.dropna(subset=["close", "high", "low", "open"])
    d = d[(d.high > 0) & (d.low > 0)]
    return d


def vol_data():
    out = {}
    for name in ["NIFTY50", "BANKNIFTY"]:
        d = yahoo_ohlc(RV / "data_raw" / f"{name}_daily_ohlc.csv")
        out[name] = {"date": d.date.tolist(), "o": d.open.round(2).tolist(), "h": d.high.round(2).tolist(),
                     "l": d.low.round(2).tolist(), "c": d.close.round(2).tolist()}
        rv = pd.read_csv(RV / "data_processed" / f"{name}_rv_5min.csv")
        rv.columns = ["date", "rv5", "rv10", "bars"]
        out[name]["rv5"] = {"date": rv.date.tolist(), "v": rv.rv5.tolist()}
    vix = pd.read_csv(RV / "data_raw" / "INDIAVIX_daily.csv").dropna()
    out["VIX"] = {"date": vix.Date.tolist(), "v": vix.VIX.round(2).tolist()}
    save("vol_series.json", out)

    # tables of results
    t = {}
    t["race"] = records(pd.read_csv(RES / "phase17_forecast_race.csv"))
    t["race2"] = records(pd.concat([pd.read_csv(RES / f"h2b_race_{n}.csv") for n in ["NIFTY50", "BANKNIFTY"]]))
    t["H_est"] = records(pd.read_csv(RES / "phase17_H_estimates.csv"))
    t["h3"] = records(pd.read_csv(RES / "h3_table.csv"))
    t["regimes"] = records(pd.read_csv(RES / "phase17_regimes.csv"))
    t["Hsens"] = records(pd.read_csv(RES / "phase16b_H_sensitivity.csv"))
    port = pd.concat([pd.read_csv(RES / f"n1_portfolio_{n}.csv") for n in ["NIFTY50", "BANKNIFTY"]])
    t["portfolio"] = records(port)
    t["intraday"] = records(pd.read_csv(RES / "h4_intraday_ratios.csv"))
    t["events"] = records(pd.read_csv(RES / "phaseH1_effects.csv"))
    t["global"] = records(pd.read_csv(RES / "phase19_global_race.csv"))
    p16 = pd.read_csv(RES / "phase16_params.csv")
    p16 = p16[p16.model.isin(["M1", "M2f", "M5", "M5f", "M7", "RFSV-GJR", "RFSV-kriging"])]
    keep = ["index", "refit_date", "model", "H_eff", "nu", "lam", "noise_var"]
    t["params"] = records(p16[[c for c in keep if c in p16.columns]])
    save("vol_tables.json", t)

    # implied volatility surface, a sample of dates
    iv = pd.read_csv(RV / "data_processed" / "nse_iv_surface.csv.gz",
                     usecols=["date", "underlying", "T", "T_days", "strike", "option_type", "F", "k", "iv", "iv_atm"])
    iv = iv[(iv.T_days >= 3) & (iv.T_days <= 400) & (iv.iv > 0.02) & (iv.iv < 1.5) & (iv.k.abs() < 0.35)]
    dates = sorted(iv.date.unique())
    pick = set(dates[::6]) | set(dates[-6:])
    for d in ["2020-03-20", "2020-03-13", "2020-03-27"]:
        near = [x for x in dates if x >= d][:1]
        pick |= set(near)
    iv = iv[iv.date.isin(pick)]
    surf = {}
    for (d, u), g in iv.groupby(["date", "underlying"]):
        g = g.sort_values(["T_days", "k"])
        surf.setdefault(u, {})[d] = {"T": g.T_days.tolist(), "k": g.k.round(4).tolist(), "iv": g.iv.round(4).tolist(),
                                     "F": round(float(g.F.iloc[0]), 1)}
    save("iv_surface.json", surf)

    cal = pd.read_csv(RV / "results" / "phase4_calibration_params.csv")
    cal = cal[cal.variant.isin(["heston", "rough_const", "rough_rolling"])]
    save("calibration.json", records(cal[["date", "underlying", "variant", "H", "V0", "theta", "kappa", "eta", "rho", "rmse_iv"]]))


# ------------------------------------------------------------------ market data for the risk desk
def market_data():
    names = ["NIFTY 50", "NIFTY BANK", "NIFTY IT", "NIFTY PHARMA", "NIFTY FMCG", "NIFTY METAL", "NIFTY AUTO",
             "NIFTY ENERGY", "NIFTY REALTY", "NIFTY PSU BANK", "NIFTY FIN SERVICE", "NIFTY MIDCAP 100",
             "NIFTY SMLCAP 100", "NIFTY INFRA", "NIFTY MEDIA", "NIFTY GS 10YR", "INDIA VIX"]
    frames = {}
    for n in names:
        f = NSE / f"{n}_day.csv"
        if not f.exists():
            print("missing", n); continue
        d = pd.read_csv(f, usecols=["date", "close"])
        d["date"] = d.date.str[:10]
        d = d[d.date >= "2015-01-01"].drop_duplicates("date").set_index("date").close
        frames[n] = d
    # Extend the NSE files (which end in May 2026) with Yahoo Finance closes, spliced at the last common date.
    ext = {"NIFTY 50": "^NSEI", "NIFTY BANK": "^NSEBANK", "NIFTY IT": "^CNXIT", "NIFTY PHARMA": "^CNXPHARMA",
           "NIFTY FMCG": "^CNXFMCG", "NIFTY METAL": "^CNXMETAL", "NIFTY AUTO": "^CNXAUTO", "NIFTY ENERGY": "^CNXENERGY",
           "NIFTY REALTY": "^CNXREALTY", "NIFTY PSU BANK": "^CNXPSUBANK", "NIFTY FIN SERVICE": "NIFTY_FIN_SERVICE.NS",
           "NIFTY INFRA": "^CNXINFRA", "INDIA VIX": "^INDIAVIX", "NIFTY GS 10YR": "LTGILTBEES.NS"}
    notes = {}
    try:
        import yfinance as yf
        syms = list(ext.values()) + ["GOLDBEES.NS", "^GSPC", "INR=X"]
        y = yf.download(syms, start="2015-01-01", progress=False, auto_adjust=False)["Close"]
        y.index = y.index.strftime("%Y-%m-%d")
        for n, sym in ext.items():
            if n not in frames or sym not in y:
                continue
            a = frames[n].dropna(); b = y[sym].dropna()
            last = a.index[-1]
            common = b.index[b.index <= last]
            if not len(common):
                continue
            k = a.loc[common[-1]] / b.loc[common[-1]] if common[-1] in a.index else a.iloc[-1] / b.loc[common[-1]]
            tail = b[b.index > last] * k
            frames[n] = pd.concat([a, tail])
            if len(tail):
                notes[n] = f"NSE file to {last}, then {sym} (Yahoo Finance) spliced" + (" by returns" if sym == "LTGILTBEES.NS" else "")
        g = y["GOLDBEES.NS"].dropna(); frames["GOLD (GOLDBEES)"] = g; notes["GOLD (GOLDBEES)"] = "Nippon Gold BeES ETF, Yahoo Finance"
        sp = (y["^GSPC"] * y["INR=X"].ffill()).dropna(); frames["S&P 500 (INR)"] = sp; notes["S&P 500 (INR)"] = "S&P 500 times USDINR, Yahoo Finance"
    except Exception as e:
        print("Yahoo extension skipped:", e)
    df = pd.DataFrame(frames).sort_index()
    df = df[df.index >= "2015-01-01"]
    df = df.dropna(subset=["NIFTY 50"])
    # drop bad blocks in the source files: points more than 40% away from the 21-day rolling median (e.g. NIFTY GS 10YR, 16-30 Nov 2015)
    for c in [c for c in df.columns if c != "INDIA VIX"]:  # VIX spikes are real
        med = df[c].rolling(21, center=True, min_periods=5).median()
        df.loc[(df[c] / med - 1).abs() > 0.4, c] = float("nan")
    df = df.ffill(limit=5)
    last_valid = {c: df[c].last_valid_index() for c in df.columns}
    out = {"date": df.index.tolist(), "series": {c: [None if pd.isna(v) else round(float(v), 2) for v in df[c]] for c in df.columns},
           "last": last_valid, "notes": notes}
    save("market.json", out)


# ------------------------------------------------------------------ credit project
def credit_data():
    T = CR / "output" / "tables"
    lb = pd.read_csv(T / "loan_book_current.csv")
    st = pd.read_csv(T / "stress_loans.csv")[["symbol", "equity_shock_march_2020_replay", "equity_shock_rate_rise_with_sector_shock"]]
    lb = lb.merge(st, on="symbol", how="left")
    cols = ["symbol", "name", "sector", "group", "E", "D", "sigma_e", "ret_1y", "dd", "V", "sigma_a", "leverage", "int_cover",
            "roa", "pd_merton", "pd_challenger", "grade", "limit", "drawn", "undrawn", "ead", "pd", "el_lgd_ibbi",
            "irb_capital_lgd_45", "basel_rho", "equity_shock_march_2020_replay", "equity_shock_rate_rise_with_sector_shock"]
    book = records(lb[cols])

    pdp = pd.read_csv(T / "pd_panel.csv", usecols=["symbol", "name", "date", "dd", "pd_merton", "pd_challenger", "leverage",
                                                    "int_cover", "sector", "group", "default_date"])
    hist = {}
    for s, g in pdp.groupby("symbol"):
        g = g.sort_values("date")
        hist[s] = {"name": g.name.iloc[-1], "sector": g.sector.iloc[-1], "group": g.group.iloc[-1],
                   "default_date": g.default_date.dropna().iloc[0] if g.default_date.notna().any() else None,
                   "date": g.date.str[:7].tolist(), "dd": g.dd.round(3).tolist(), "pd": g.pd_merton.tolist(),
                   "pdc": g.pd_challenger.tolist(), "lev": g.leverage.round(3).tolist()}

    tabs = {}
    for f in ["validation_auc", "calibration", "lead_time", "stress_summary", "portfolio_summary", "backtest_2018",
              "early_warning_summary", "loss_distribution_current", "loss_distribution_backtest", "stress_migration_march2020"]:
        d = pd.read_csv(T / f"{f}.csv")
        tabs[f] = records(d)
    tabs["params"] = json.loads((T / "model_parameters.json").read_text())
    tabs["defaults"] = records(pd.read_csv(CR / "data" / "inputs" / "default_events.csv")[["symbol", "name", "sector", "default_date", "event"]])

    E = CR / "ecl" / "data"
    ecl = pd.read_csv(E / "result_current.csv")
    tabs["ecl_current"] = records(ecl[["symbol", "stage", "model", "floor", "provision", "old", "start", "pd", "ead", "drawn"]])
    tabs["ecl_trigger"] = records(pd.read_csv(E / "trigger_test.csv"))
    rs = pd.read_csv(E / "result_stress.csv")
    tabs["ecl_stress"] = records(rs[["symbol", "stage", "model", "floor", "provision", "pd"]])

    C = CR / "counterparty" / "data"
    tabs["cp_exposure"] = records(pd.read_csv(C / "exposure.csv"))
    tabs["cp_link"] = records(pd.read_csv(C / "link_by_company.csv"))
    tabs["cp_table"] = records(pd.read_csv(C / "wrong_way_table.csv"))
    fx = pd.read_csv(C / "usdinr.csv")
    tabs["usdinr"] = {"date": fx.date.tolist(), "v": fx.close.round(3).tolist()}
    save("credit_book.json", {"book": book, "tables": tabs})
    save("credit_history.json", hist)


# ------------------------------------------------------------------ corporate finance projects
def corp_data():
    S = PROJ / "1.3 Sun Organon Merger Model"
    D = PROJ / "1.4 Deepak Nitrite Price Belief"
    out = {}
    res = json.loads((S / "results.json").read_text())
    sim = pd.read_csv(S / "data" / "simulation.csv")
    out["sun_results"] = res
    out["sun_sim"] = records(sim.round(4))
    for n in ["px_sun", "px_nifty", "px_pharma"]:
        d = pd.read_csv(S / "data" / f"{n}.csv")
        out[n] = {"date": d.date.tolist(), "v": d["close"].round(2).tolist()}
    dv = pd.read_csv(D / "data" / "simulated_value.csv", header=None)[0]
    out["dn_sim"] = dv.round(1).tolist()
    px = pd.read_csv(D / "data" / "px_dn.csv")
    px = px[px.date >= "2015-01-01"]
    out["px_dn"] = {"date": px.date.tolist(), "v": px.close.round(2).tolist()}
    ny = pd.read_csv(D / "data" / "px_nifty.csv")
    ny = ny[ny.date >= "2015-01-01"]
    out["px_dn_nifty"] = {"date": ny.date.tolist(), "v": ny["close"].round(2).tolist()}
    save("corp.json", out)


if __name__ == "__main__":
    vol_data()
    market_data()
    credit_data()
    corp_data()
