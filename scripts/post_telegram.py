"""Posts the evening risk report to a Telegram channel. Runs only when TELEGRAM_TOKEN and TELEGRAM_CHAT are set
(as GitHub repository secrets). Setup steps are in DEPLOY.md."""
import json, os, sys
from pathlib import Path

import requests

token, chat = os.environ.get("TELEGRAM_TOKEN", ""), os.environ.get("TELEGRAM_CHAT", "")
if not token or not chat:
    print("Telegram not set up, skipping")
    sys.exit(0)

B = json.loads((Path(__file__).resolve().parent.parent / "public" / "data" / "insights" / "brief.json").read_text(encoding="utf-8"))
# one post per session: a later catch-up run for the same date posts nothing
mark = Path(__file__).resolve().parent.parent / ".cache-nse" / "telegram_last.txt"
if mark.exists() and mark.read_text().strip() == B["date"]:
    print("Already posted for", B["date"])
    sys.exit(0)
site = "https://sumukhanayak.github.io/finzoid/"
n, v = B["nifty"], B["vol"]
sign = lambda x: ("+" if x is not None and x > 0 else "") + (f"{x:.2f}" if x is not None else "–")
lines = [
    f"<b>FinZoid risk report · {B['date']}</b>",
    f"NIFTY 50 {n['close']:,.0f} ({sign(n['ret'])}%) · regime {B['regime']}",
    f"1-day VaR 99%: {B['var']['fhs99']}% · India VIX {v['vix']} · ATM IV {v['atm_iv']}%",
    "",
    *[f"• {x}" for x in B["highlights"]],
    "",
    "Top gainers: " + ", ".join(f"{t} {sign(x)}%" for t, _, x in B["gainers"][:3]),
    "Top losers: " + ", ".join(f"{t} {sign(x)}%" for t, _, x in B["losers"][:3]),
    "",
    f'<a href="{site}#/today/brief">Full report</a> · For study only, not investment advice.',
]
# live record of the Algo Trader paper books (no stock names: positions are only shown on the site after a delay)
try:
    L = json.loads((Path(__file__).resolve().parent.parent / "public" / "data" / "insights" / "algo" / "live.json").read_text(encoding="utf-8"))
    bk = L["books"]; c0 = L["cash0"]
    w, n = bk["with_news"]["eq"][-1][1] / c0 - 1, bk["no_news"]["eq"][-1][1] / c0 - 1
    lines[-1:-1] = [f"Algo Trader paper books since {L['start']}: with news filter {w * 100:+.2f}%, without {n * 100:+.2f}% (<a href=\"{site}#/algo/live\">live record</a>)", ""]
except Exception as e:
    print("no algo summary:", e)
r = requests.post(f"https://api.telegram.org/bot{token}/sendMessage",
                  json={"chat_id": chat, "text": "\n".join(lines), "parse_mode": "HTML", "disable_web_page_preview": True}, timeout=30)
print("Telegram:", r.status_code, r.json().get("ok"))
if r.ok:
    mark.parent.mkdir(exist_ok=True)
    mark.write_text(B["date"])
