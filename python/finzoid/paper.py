"""Paper trading with FinZoid prices, under the same rules as the website's Paper Trading.

    from finzoid import PaperAccount
    acct = PaperAccount("in")            # Rs 10 lakh of virtual money, saved to finzoid_paper_in.json
    acct.buy("RELIANCE", 20)             # market order
    acct.buy("TCS", 5, limit=2400)       # limit order
    acct.update()                        # fill pending orders at prices published since they were placed
    print(acct.summary()); print(acct.positions())

Fairness rule: an order fills only at a price that appeared AFTER the order was placed. First the delayed
5-minute prices of the current session (NIFTY 100, indices, ETFs, US list), then the official closes of later
trading days. So nobody can trade at a price they already know. Unfilled orders expire after 30 trading days.
No short selling, no leverage. Indian delivery charges (STT, stamp duty, exchange, SEBI, GST, DP charge) and
US SEC and FINRA fees are deducted, with zero brokerage. Virtual money only; nothing here is advice.
"""
from __future__ import annotations

import json
import math
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd

from .data import Client, client

MARKETS = {
    "in": {"name": "India (NSE)", "cash0": 1_000_000, "cur": "Rs", "tz": "Asia/Kolkata", "close": (15, 30)},
    "us": {"name": "US (NYSE, Nasdaq)", "cash0": 10_000, "cur": "$", "tz": "America/New_York", "close": (16, 0)},
}


def charges(market: str, side: str, value: float, qty: float) -> float:
    """Charges for one order, same as the website (delivery, zero brokerage)."""
    if market == "us":
        sec = value * 27.8e-6 if side == "sell" else 0
        taf = min(0.000166 * qty, 8.3) if side == "sell" else 0
        return sec + taf
    stt = 0.001 * value
    stamp = 0.00015 * value if side == "buy" else 0
    exch = 0.0000307 * value
    sebi = 0.000001 * value
    gst = 0.18 * (exch + sebi)
    dp = 15.34 if side == "sell" else 0
    return stt + stamp + exch + sebi + gst + dp


def _hits(o, c):
    if o["type"] == "market":
        return True
    if o["type"] == "limit":
        return c <= o["lim"] if o["side"] == "buy" else c >= o["lim"]
    return c <= o["lim"]  # stop (sell when the price falls to the stop)


class PaperAccount:
    def __init__(self, market: str = "in", file: str | Path | None = None, data: Client | None = None):
        if market not in MARKETS:
            raise ValueError("market must be 'in' or 'us'")
        self.market = market
        self.mk = MARKETS[market]
        self.data = data or client()
        self.file = Path(file or f"finzoid_paper_{market}.json")
        if self.file.exists():
            self.acct = json.loads(self.file.read_text(encoding="utf-8"))
        else:
            self.acct = self._blank()
            self._save()

    # ------------------------------------------------------------ state
    def _blank(self):
        return {"market": self.market, "cash0": self.mk["cash0"], "cash": self.mk["cash0"], "pos": {}, "orders": [], "fills": [], "rej": [],
                "created": self._last_close_date()}

    def _save(self):
        self.file.write_text(json.dumps(self.acct, indent=1), encoding="utf-8")

    def reset(self):
        """Start again with fresh virtual money."""
        self.acct = self._blank()
        self._save()

    # ------------------------------------------------------------ market data
    def _cal(self):
        return self.data.us_calendar() if self.market == "us" else self.data.calendar()

    def _last_close_date(self):
        if self.market == "us":
            return self.data.get("us/index.json")["date"]
        return self.data.calendar()[-1]

    def _closes(self, t):
        df = self.data.prices(("US:" + t) if self.market == "us" else t)
        s = df["adj_close"].where(df["adj_close"].notna(), df["close"])
        return {d.strftime("%Y-%m-%d"): float(v) for d, v in s.dropna().items()}

    def _live(self, t):
        q = self.data._live().get(self.market) or {}
        r = (q.get("rows") or {}).get(t)
        return (q.get("date"), r) if r and r.get("m") and r.get("c") else (q.get("date"), None)

    def _session_ended(self, date):
        h, m = self.mk["close"]
        end = datetime.strptime(date, "%Y-%m-%d").replace(hour=h, minute=m, tzinfo=ZoneInfo(self.mk["tz"]))
        return datetime.now(timezone.utc) >= end

    def symbols(self) -> list[str]:
        """Symbols you can trade in this market."""
        if self.market == "us":
            return [r["t"] for r in self.data.get("us/index.json")["rows"]]
        u = self.data.get("portal/universe.json")["series"]
        return [s["t"] for s in u if s["g"] != "Index" and s["t"] != "USDINR"]

    def price(self, t: str) -> float | None:
        """Latest known price: the delayed quote when newer than the last close, otherwise the last close."""
        t = t.upper()
        qd, r = self._live(t)
        last = self._last_close_date()
        if r and qd and qd > last:
            return float(r["p"])
        cl = self._closes(t)
        return cl[max(cl)] if cl else None

    # ------------------------------------------------------------ orders
    def buy(self, ticker: str, qty: float, limit: float | None = None) -> dict:
        """Buy at the next published price (market order), or at `limit` or lower."""
        return self.place(ticker, "buy", qty, "limit" if limit is not None else "market", limit)

    def sell(self, ticker: str, qty: float, limit: float | None = None, stop: float | None = None) -> dict:
        """Sell at the next published price, at `limit` or higher, or once the price falls to `stop`."""
        if limit is not None and stop is not None:
            raise ValueError("give either limit or stop, not both")
        typ = "limit" if limit is not None else "stop" if stop is not None else "market"
        return self.place(ticker, "sell", qty, typ, limit if limit is not None else stop)

    def place(self, ticker: str, side: str, qty: float, type: str = "market", lim: float | None = None) -> dict:
        t = ticker.upper().removeprefix("US:")
        if t not in set(self.symbols()):
            raise ValueError(f"{t} is not tradable in {self.mk['name']}; see symbols()")
        if side not in ("buy", "sell") or type not in ("market", "limit", "stop"):
            raise ValueError("side is buy or sell; type is market, limit or stop")
        qty = float(qty)
        if self.market == "in" and qty != int(qty):
            raise ValueError("Indian shares trade in whole numbers")
        qty = round(qty, 2)
        if qty <= 0:
            raise ValueError("quantity must be positive (whole shares in India, up to 2 decimals in the US)")
        if type != "market" and not (lim and lim > 0):
            raise ValueError("limit and stop orders need a positive price")
        last = self._last_close_date()
        qd, _ = self._live("NIFTY50" if self.market == "in" else "SPY")
        placed = qd if qd and qd > last and self._session_ended(qd) else last
        o = {"id": uuid.uuid4().hex[:10], "t": t, "side": side, "q": qty, "type": type, "lim": lim, "placed": placed,
             "ts": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        self.acct["orders"].append(o)
        self._save()
        return o

    def cancel(self, order_id: str) -> bool:
        n = len(self.acct["orders"])
        self.acct["orders"] = [o for o in self.acct["orders"] if o["id"] != order_id]
        self._save()
        return len(self.acct["orders"]) < n

    def update(self) -> list[dict]:
        """Fill pending orders at prices published after each order. Returns the new fills and rejections."""
        cal = self._cal()
        now = time.time()
        out = []
        for o in list(self.acct["orders"]):
            px = self._closes(o["t"])
            after = [d for d in cal if d > o["placed"]]
            qd, r = self._live(o["t"])
            days = after + ([qd] if r and qd and qd > o["placed"] and qd not in after else [])
            t0 = datetime.fromisoformat(o["ts"]).timestamp()
            fill = None
            for d in days:
                if r and d == qd:  # that session's delayed 5-minute prices come before its close
                    for m, c in zip(r["m"], r["c"]):
                        end = r["e0"] + 60 * m + 300
                        if end <= t0 or c is None or end > now:
                            continue
                        if _hits(o, c):
                            fill = (qd, float(c))
                            break
                    if fill:
                        break
                c = px.get(d)
                if c is not None and _hits(o, c):
                    fill = (d, c)
                    break
            if fill:
                out.append(self._exec(o, *fill))
            elif len(after) >= 30:
                self.acct["orders"].remove(o)
                rj = {**o, "why": "expired after 30 trading days", "d": cal[-1]}
                self.acct["rej"].append(rj)
                out.append(rj)
        self._save()
        return out

    def _exec(self, o, d, px):
        A = self.acct
        A["orders"] = [x for x in A["orders"] if x["id"] != o["id"]]
        value = px * o["q"]
        fee = charges(self.market, o["side"], value, o["q"])
        held = A["pos"].get(o["t"])
        if o["side"] == "buy":
            if value + fee > A["cash"] + 1e-6:
                rj = {**o, "why": f"not enough cash at the fill price {px:.2f}", "d": d}
                A["rej"].append(rj)
                return rj
            A["cash"] -= value + fee
            q0, a0 = (held["q"], held["avg"]) if held else (0, 0)
            A["pos"][o["t"]] = {"q": q0 + o["q"], "avg": (q0 * a0 + value + fee) / (q0 + o["q"])}
            f = {"id": o["id"], "t": o["t"], "side": "buy", "q": o["q"], "px": px, "fee": fee, "d": d}
        else:
            if not held or held["q"] < o["q"] - 1e-9:
                rj = {**o, "why": "not enough shares to sell", "d": d}
                A["rej"].append(rj)
                return rj
            A["cash"] += value - fee
            pnl = (px - held["avg"]) * o["q"] - fee
            held["q"] -= o["q"]
            if held["q"] < 1e-9:
                del A["pos"][o["t"]]
            f = {"id": o["id"], "t": o["t"], "side": "sell", "q": o["q"], "px": px, "fee": fee, "d": d, "pnl": pnl}
        A["fills"].append(f)
        return f

    # ------------------------------------------------------------ reports
    def positions(self) -> pd.DataFrame:
        rows = []
        for t, p in self.acct["pos"].items():
            last = self.price(t)
            rows.append({"ticker": t, "qty": p["q"], "avg_cost": p["avg"], "last": last, "value": p["q"] * last if last else None,
                         "pnl": (last - p["avg"]) * p["q"] if last else None, "pnl_pct": last / p["avg"] - 1 if last else None})
        return pd.DataFrame(rows, columns=["ticker", "qty", "avg_cost", "last", "value", "pnl", "pnl_pct"]).set_index("ticker")

    def summary(self) -> dict:
        pos = self.positions()
        inv = float(pos["value"].sum()) if len(pos) else 0.0
        val = self.acct["cash"] + inv
        return {"market": self.mk["name"], "cash": self.acct["cash"], "invested": inv, "value": val, "start": self.acct["cash0"],
                "return": val / self.acct["cash0"] - 1, "open_orders": len(self.acct["orders"]), "trades": len(self.acct["fills"]),
                "charges_paid": sum(f["fee"] for f in self.acct["fills"]), "since": self.acct["created"]}

    def orders(self) -> pd.DataFrame:
        return pd.DataFrame(self.acct["orders"])

    def fills(self) -> pd.DataFrame:
        return pd.DataFrame(self.acct["fills"])

    def rejected(self) -> pd.DataFrame:
        return pd.DataFrame(self.acct["rej"])

    def __repr__(self):
        s = self.summary()
        cur = self.mk["cur"]
        return f"<PaperAccount {s['market']}: value {cur} {s['value']:,.0f} ({s['return']:+.2%}), cash {cur} {s['cash']:,.0f}, {s['open_orders']} open orders>"
