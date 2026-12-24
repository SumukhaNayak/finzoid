"""Checks that the published data is fresh and sane. Prints each problem and sets stale=true for the workflow,
which then marks the run as failed so GitHub sends an email. The site itself is still published."""
import json, os
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd

D = Path(__file__).resolve().parent.parent / "public" / "data"
now = pd.Timestamp.now(tz="Asia/Kolkata")
problems = []


def j(p):
    try:
        return json.loads((D / p).read_text(encoding="utf-8"))
    except Exception as e:
        problems.append(f"{p}: cannot read ({e})")
        return None


# the most recent weekday whose close should be out by now (NSE files arrive in the evening)
exp = now.date() if now.hour >= 20 else now.date() - timedelta(days=1)
while exp.weekday() >= 5:
    exp -= timedelta(days=1)
grace = 4  # calendar days, covers market holidays and long weekends

cal = j("portal/cal.json")
if cal and (exp - datetime.fromisoformat(cal[-1]).date()).days > grace:
    problems.append(f"prices end on {cal[-1]}, expected about {exp}")
days = j("portal/fo/days.json")
if days and (exp - datetime.fromisoformat(days["fut"][1]).date()).days > grace:
    problems.append(f"F&O data ends on {days['fut'][1]}")
mk = j("market.json")
if mk and (exp - datetime.fromisoformat(mk["date"][-1]).date()).days > grace:
    problems.append(f"market tape ends on {mk['date'][-1]}")
news = j("news.json")
if news:
    built = pd.Timestamp(news["built"])
    if (now - built).total_seconds() > 9 * 3600:
        problems.append(f"news last built {news['built']}")
stats = j("portal/fo/idx_stats.json")
if stats:
    last = [s for s in stats if s[1] == "NIFTY"][-1]
    if last[5] is None or not 4 <= last[5] <= 80:
        problems.append(f"NIFTY ATM IV looks wrong: {last[5]}")
for p in ("insights/brief.json", "insights/iv_latest.json", "insights/volfc.json", "insights/credit_watch.json", "insights/flows.json"):
    x = j(p)
    if x is not None:
        dt = x.get("date") or x.get("built", "")[:10] or (x.get("d") or [""])[-1]
        if dt and (exp - datetime.fromisoformat(dt[:10]).date()).days > grace:
            problems.append(f"{p} is from {dt[:10]}")

for p in problems:
    print("PROBLEM:", p)
print("data check:", "stale" if problems else "all fresh")
out = os.environ.get("GITHUB_OUTPUT")
if out:
    with open(out, "a") as f:
        f.write(f"stale={'true' if problems else 'false'}\n")
