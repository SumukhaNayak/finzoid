"""Decide whether a scheduled run should rebuild everything (prices, futures, analytics) or only the news.

GitHub often skips the 8 pm IST start, so any scheduled run rebuilds everything when the price history is older than
the latest finished NSE session (after 19:30 IST on a weekday). On an NSE holiday the newest session never arrives, so
after four tries for the same day it stops trying. Prints FULL=true or FULL=false for $GITHUB_ENV.
"""
import json
import os
from datetime import datetime, timedelta, timezone

ist = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
day = ist.date()
if ist.weekday() > 4 or (ist.hour * 60 + ist.minute) < 19 * 60 + 30:
    day -= timedelta(days=1)
while day.weekday() > 4:
    day -= timedelta(days=1)
want = day.isoformat()
try:
    last = json.load(open("public/data/portal/cal.json"))[-1]
except Exception:
    last = ""
tries_f = ".cache-nse/full_tries.json"
try:
    tries = json.load(open(tries_f))
except Exception:
    tries = {}
need = last < want and tries.get(want, 0) < 4
if need:
    tries = {want: tries.get(want, 0) + 1}
    os.makedirs(".cache-nse", exist_ok=True)
    json.dump(tries, open(tries_f, "w"))
print(f"FULL={'true' if need else 'false'}")
print(f"price history ends {last or 'unknown'}, latest finished session {want}, full rebuild: {need}", file=__import__('sys').stderr)
