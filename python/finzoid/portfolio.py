"""Portfolio numbers, computed the same way as FinZoid's Portfolio Lab.

Holdings are given as quantities (shares or fund units): {'RELIANCE': 50, 'TCS': 10, 'MF:118632': 1200.5, 'US:AAPL': 3}.
Each holding's weight is quantity × last price (US shares in rupees). The mix is held at those weights every day
(rebalanced daily), as in Portfolio Lab.
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

from .data import Client, client

RF = 0.065  # risk-free rate for Sharpe, Sortino and alpha (about the 1-year T-bill)
WINDOWS = {"1y": 253, "3y": 757, "5y": 1261}


class Portfolio:
    def __init__(self, holdings: dict, window: str = "3y", benchmark: str = "NIFTY50", data: Client | None = None):
        if not holdings:
            raise ValueError("holdings is empty")
        self.data = data or client()
        self.holdings = {k: float(v) for k, v in holdings.items() if float(v) > 0}
        self.benchmark = benchmark
        px = self.data.close(list(self.holdings) + [benchmark])
        cal = px.index
        back = WINDOWS.get(window, len(cal))
        start = cal[max(0, len(cal) - back)]
        last = px.ffill().iloc[-1]
        self.last_price = last[list(self.holdings)]
        self.values = self.last_price * pd.Series(self.holdings)
        self.value = float(self.values.sum())
        self.weights = self.values / self.value
        P = px[px.index >= start].dropna()
        if len(P) < 60:
            raise ValueError("these holdings share fewer than 60 trading days of history; use a longer window or other holdings")
        R = P.pct_change().dropna()
        self.asset_returns = R[list(self.holdings)]
        self.bench_returns = R[benchmark]
        self.returns = (self.asset_returns * self.weights).sum(axis=1)

    def stats(self) -> dict:
        """CAGR, volatility, Sharpe, Sortino, worst fall, Calmar, beta, alpha (with t-stat), R², tracking error, information ratio."""
        return stats(self.returns, self.bench_returns)

    def var(self, level: float = 0.99, horizon_days: int = 1) -> dict:
        """Historical and normal VaR and expected shortfall, in % and in rupees, scaled by the square root of time."""
        r = self.returns.values
        q = np.quantile(r, 1 - level)
        es = r[r <= q].mean()
        z = _norm_inv(level)
        mu, sd = r.mean(), r.std(ddof=1)
        k = math.sqrt(horizon_days)
        out = {"level": level, "horizon_days": horizon_days,
               "hist_var": -q * k, "hist_es": -es * k, "normal_var": (z * sd - mu) * k,
               "normal_es": (sd * math.exp(-z * z / 2) / math.sqrt(2 * math.pi) / (1 - level) - mu) * k}
        out.update({key + "_rs": out[key] * self.value for key in ["hist_var", "hist_es", "normal_var", "normal_es"]})
        return {k: float(v) for k, v in out.items()}

    def risk_contributions(self) -> pd.DataFrame:
        """Share of the money vs share of the risk (component variance), which add up to 100%."""
        C = self.asset_returns.cov().values
        w = self.weights.values
        mrc = C @ w
        share = w * mrc / (w @ mrc)
        return pd.DataFrame({"weight": w, "risk_share": share}, index=self.weights.index)

    def drawdown(self) -> pd.Series:
        g = (1 + self.returns).cumprod()
        return g / g.cummax() - 1

    def table(self) -> pd.DataFrame:
        """Each holding: quantity, last price, value, weight and its own numbers over the same days."""
        rows = []
        for t in self.holdings:
            s = stats(self.asset_returns[t], self.bench_returns)
            rows.append({"ticker": t, "quantity": self.holdings[t], "last_price": self.last_price[t], "value": self.values[t], "weight": self.weights[t],
                         "cagr": s["cagr"], "vol": s["vol"], "sharpe": s["sharpe"], "max_drawdown": s["mdd"], "beta": s["beta"]})
        return pd.DataFrame(rows).set_index("ticker")


def stats(r: pd.Series, rb: pd.Series | None = None) -> dict:
    r = pd.Series(r).dropna()
    n = len(r)
    yrs = n / 252
    tot = float((1 + r).prod())
    vol = float(r.std(ddof=1) * math.sqrt(252))
    mu = float(r.mean() * 252)
    down = math.sqrt(float((np.minimum(r, 0) ** 2).sum()) / n) * math.sqrt(252)
    g = (1 + r).cumprod()
    mdd = float((g / g.cummax() - 1).min())
    cagr = tot ** (1 / yrs) - 1
    out = {"days": n, "years": yrs, "total_return": tot - 1, "cagr": cagr, "vol": vol, "sharpe": (mu - RF) / vol, "sortino": (mu - RF) / down,
           "mdd": mdd, "calmar": cagr / -mdd if mdd < 0 else float("nan"), "best_day": float(r.max()), "worst_day": float(r.min())}
    if rb is not None:
        b = pd.Series(rb).reindex(r.index).values
        x = r.values
        mb, mr = b.mean(), x.mean()
        sxx = ((b - mb) ** 2).sum()
        beta = ((b - mb) * (x - mr)).sum() / sxx
        a = mr - beta * mb
        e = x - a - beta * b
        se_a = math.sqrt((e @ e) / (n - 2) * (1 / n + mb * mb / sxx))
        te = x - b
        out.update({"beta": beta, "alpha": a * 252, "alpha_t": a / se_a, "r2": 1 - (e @ e) / ((x - mr) ** 2).sum(),
                    "tracking_error": te.std(ddof=1) * math.sqrt(252), "info_ratio": te.mean() * 252 / (te.std(ddof=1) * math.sqrt(252))})
        bt = float((1 + pd.Series(b)).prod())
        out["bench_cagr"] = bt ** (1 / yrs) - 1
    return {k: (float(v) if isinstance(v, (float, np.floating)) else v) for k, v in out.items()}


def _norm_inv(p: float) -> float:
    # Acklam's rational approximation (error below 1.2e-9)
    a = [-3.969683028665376e01, 2.209460984245205e02, -2.759285104469687e02, 1.383577518672690e02, -3.066479806614716e01, 2.506628277459239e00]
    b = [-5.447609879822406e01, 1.615858368580409e02, -1.556989798598866e02, 6.680131188771972e01, -1.328068155288572e01]
    c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e00, -2.549732539343734e00, 4.374664141464968e00, 2.938163982698783e00]
    d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e00, 3.754408661907416e00]
    lo = 0.02425
    if p < lo:
        q = math.sqrt(-2 * math.log(p))
        return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    if p > 1 - lo:
        return -_norm_inv(1 - p)
    q = p - 0.5
    r = q * q
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
