"""
FinZoid News & Sentiment: collects market headlines, scores their tone and measures the market's reaction.

Steps
  1. Headlines from public RSS feeds (Economic Times, Business Standard, Mint, BusinessLine, RBI, Google News).
     Only the headline, source, time and link are kept.
  2. Tone of each headline:
       * FinBERT (Araci 2019; ProsusAI/finbert), a BERT model trained on financial news: P(positive) - P(negative).
       * Loughran-McDonald (2011) finance word lists, plus a short market-headline extension, as a transparent check.
  3. Tags: which NIFTY 100 companies, sectors and macro themes a headline mentions.
  4. Market reaction: for company news, the stock's return and abnormal return (stock minus beta x NIFTY)
     on the first trading session after the headline (event study, MacKinlay 1997).
  5. Daily tone index vs NIFTY returns.

Output: public/data/news.json and public/data/lexicon.json
Run after scripts/build_portal.py:  python -X utf8 scripts/build_news.py
Made by Sumukha K Nayak.
"""
import html, json, math, os, re, sys, time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import feedparser
import numpy as np
import requests

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
PORTAL = DATA / "portal"
IST = timezone(timedelta(hours=5, minutes=30))
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"}

GN = "https://news.google.com/rss/search?hl=en-IN&gl=IN&ceid=IN:en&q="
FEEDS = [
    ("Economic Times", "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms"),
    ("Business Standard", "https://www.business-standard.com/rss/markets-106.rss"),
    ("Mint", "https://www.livemint.com/rss/markets"),
    ("BusinessLine", "https://www.thehindubusinessline.com/markets/feeder/default.rss"),
    ("RBI", "https://www.rbi.org.in/pressreleases_rss.xml"),
] + [("Google News", GN + q) for q in [
    "Nifty+OR+Sensex+when:30d", "stock+market+India+when:14d", "RBI+repo+rate+when:30d", "rupee+dollar+when:30d",
    "FPI+OR+FII+India+when:30d", "crude+oil+India+when:30d", "India+inflation+CPI+when:30d", "quarterly+results+India+shares+when:14d",
    "Nifty+Bank+when:14d", "Nifty+IT+shares+when:14d", "pharma+shares+India+when:14d", "auto+shares+India+when:14d",
]]

# ---------------------------------------------------------------- tags
SECTORS = {
    "Banks": ["bank", "banks", "banking", "lender", "lenders", "npa", "deposit", "credit growth"],
    "IT": ["it stocks", "it shares", "software", "infotech", "tech services", "it services", "nifty it"],
    "Pharma": ["pharma", "drug", "usfda", "healthcare", "medicine"],
    "Auto": ["auto", "automobile", "car sales", "two-wheeler", "vehicle", "ev "],
    "Metals": ["metal", "steel", "aluminium", "copper", "iron ore", "mining"],
    "Energy": ["oil", "crude", "gas", "refin", "power", "energy", "coal"],
    "FMCG": ["fmcg", "consumer goods", "consumption", "rural demand"],
    "Realty": ["realty", "real estate", "housing", "property"],
    "Telecom": ["telecom", "tariff hike", "5g", "spectrum"],
}
MACRO = {
    "RBI and rates": ["rbi", "repo", "monetary policy", "rate cut", "rate hike", "mpc", "liquidity"],
    "Inflation": ["inflation", "cpi", "wpi", "prices rose", "food prices"],
    "Rupee": ["rupee", "inr", "forex", "usd/inr", "dollar index"],
    "Foreign flows": ["fpi", "fii", "foreign investors", "foreign portfolio", "outflow", "inflow"],
    "Crude oil": ["crude", "brent", "oil prices", "opec"],
    "Global and Fed": ["fed", "federal reserve", "us yields", "treasury", "wall street", "china", "tariff"],
    "Growth": ["gdp", "growth", "iip", "pmi", "manufacturing"],
    "Government": ["budget", "fiscal", "gst", "tax", "government", "sebi"],
}
# How each theme usually reaches Indian markets (textbook transmission, not a forecast)
TRANSMISSION = {
    "RBI and rates": "Lower rates help banks' loan growth, NBFCs, real estate and autos (cheaper loans) and lift bond prices; higher rates do the reverse.",
    "Inflation": "Higher inflation makes rate cuts less likely, which weighs on rate-sensitive sectors and bonds; consumer staples face input-cost pressure.",
    "Rupee": "A weaker rupee helps exporters (IT, pharma) and hurts importers (oil marketing, airlines) and firms with dollar debt.",
    "Foreign flows": "FPI selling usually pressures large banks and index heavyweights and weakens the rupee; buying does the reverse.",
    "Crude oil": "Costlier crude hurts oil marketing firms, paints, airlines, tyres and the rupee, and helps upstream producers such as ONGC.",
    "Global and Fed": "Higher US yields or a hawkish Fed pull money out of emerging markets; IT is most exposed to US demand.",
    "Growth": "Stronger growth data supports cyclicals: banks, capital goods, autos and metals.",
    "Government": "Policy and tax changes move the sectors they touch; SEBI rules mainly affect brokers, exchanges and F&O volumes.",
}
ALIAS = {  # common names in headlines -> NSE symbol
    "sbi": "SBIN", "state bank": "SBIN", "l&t": "LT", "larsen": "LT", "m&m": "M&M", "mahindra & mahindra": "M&M",
    "infosys": "INFY", "tcs": "TCS", "airtel": "BHARTIARTL", "hdfc bank": "HDFCBANK", "icici bank": "ICICIBANK",
    "kotak": "KOTAKBANK", "axis bank": "AXISBANK", "reliance": "RELIANCE", "ril": "RELIANCE", "itc": "ITC", "hul": "HINDUNILVR",
    "hindustan unilever": "HINDUNILVR", "maruti": "MARUTI", "tata motors": "TATAMOTORS", "tata steel": "TATASTEEL", "wipro": "WIPRO",
    "hcl tech": "HCLTECH", "hcltech": "HCLTECH", "tech mahindra": "TECHM", "sun pharma": "SUNPHARMA", "dr reddy": "DRREDDY",
    "cipla": "CIPLA", "bajaj finance": "BAJFINANCE", "bajaj finserv": "BAJAJFINSV", "adani ports": "ADANIPORTS", "adani enterprises": "ADANIENT",
    "ongc": "ONGC", "ntpc": "NTPC", "power grid": "POWERGRID", "coal india": "COALINDIA", "asian paints": "ASIANPAINT", "titan": "TITAN",
    "nestle": "NESTLEIND", "ultratech": "ULTRACEMCO", "jsw steel": "JSWSTEEL", "hindalco": "HINDALCO", "eicher": "EICHERMOT",
    "hero motocorp": "HEROMOTOCO", "bajaj auto": "BAJAJ-AUTO", "indusind": "INDUSINDBK", "zomato": "ETERNAL", "eternal": "ETERNAL",
    "bpcl": "BPCL", "ioc": "IOC", "indian oil": "IOC", "dmart": "DMART", "avenue supermarts": "DMART", "lic": "LICI", "trent": "TRENT",
    "vedanta": "VEDL", "dlf": "DLF", "hal": "HAL", "hindustan aeronautics": "HAL", "bel": "BEL", "bharat electronics": "BEL",
    "pidilite": "PIDILITIND", "britannia": "BRITANNIA", "divi's": "DIVISLAB", "apollo hospitals": "APOLLOHOSP", "shriram finance": "SHRIRAMFIN",
    "jio financial": "JIOFIN", "tata power": "TATAPOWER", "tata consumer": "TATACONSUM", "grasim": "GRASIM", "siemens": "SIEMENS",
    "bank of baroda": "BANKBARODA", "pnb": "PNB", "punjab national": "PNB", "canara bank": "CANBK", "godrej consumer": "GODREJCP",
}

# ---------------------------------------------------------------- lexicon
EXTRA_POS = ["rally", "rallies", "rallied", "surge", "surges", "surged", "soar", "soars", "soared", "jump", "jumps", "jumped", "gain", "gains",
             "gained", "rise", "rises", "rose", "climb", "climbs", "climbed", "rebound", "rebounds", "rebounded", "upgrade", "upgrades",
             "upgraded", "beat", "beats", "record high", "outperform", "outperforms", "bullish", "inflow", "inflows", "buy", "recovery",
             "boost", "boosts", "boosted", "rate cut", "advance", "advances"]
EXTRA_NEG = ["slump", "slumps", "slumped", "plunge", "plunges", "plunged", "tumble", "tumbles", "tumbled", "crash", "crashes", "crashed",
             "fall", "falls", "fell", "drop", "drops", "dropped", "slide", "slides", "slid", "sink", "sinks", "sank", "downgrade",
             "downgrades", "downgraded", "miss", "misses", "missed", "selloff", "sell-off", "bearish", "outflow", "outflows", "sell",
             "weak", "weaker", "rate hike", "slowdown", "fear", "fears", "worries"]
KEEP_DAYS = 180     # headlines kept in the archive
NEGATORS = {"not", "no", "never", "without", "despite", "fails", "failed", "hardly"}


def load_lm():
    p = ROOT / "scripts" / "lm_lexicon.csv"
    pos, neg = [], []
    for line in p.read_text(encoding="utf-8").splitlines()[1:]:
        w, y = line.rsplit(",", 1)
        (pos if float(y) > 0 else neg).append(w.strip('"'))
    return pos, neg


def lex_score(text, POS, NEG):
    toks = re.findall(r"[a-z][a-z'\-&]*", text.lower())
    joined = " " + " ".join(toks) + " "
    hits, s = [], 0
    for i, t in enumerate(toks):
        v = 1 if t in POS else -1 if t in NEG else 0
        if v:
            if any(x in NEGATORS for x in toks[max(0, i - 3):i]): v = -v
            s += v; hits.append([t, v])
    for ph, v in [(p, 1) for p in POS if " " in p] + [(p, -1) for p in NEG if " " in p]:
        if f" {ph} " in joined: s += v; hits.append([ph, v])
    n = len(hits)
    return (s / n if n else 0.0), hits


# ---------------------------------------------------------------- fetch
def clean_title(t):
    t = html.unescape(re.sub(r"<[^>]+>", "", t or "")).strip()
    return re.sub(r"\s+", " ", t)


def fetch_all():
    items, seen = [], set()
    for src, url in FEEDS:
        try:
            r = requests.get(url, headers=UA, timeout=25)
            f = feedparser.parse(r.content)
        except Exception as e:
            print("  feed failed", src, e); continue
        for e in f.entries:
            title = clean_title(e.get("title"))
            source = src
            if src == "Google News" and " - " in title:  # "Headline - Publisher"
                title, source = title.rsplit(" - ", 1)
            tp = e.get("published_parsed") or e.get("updated_parsed")
            if not title or not tp or JUNK.search(title): continue
            dt = datetime(*tp[:6], tzinfo=timezone.utc).astimezone(IST)
            key = re.sub(r"[^a-z0-9]", "", title.lower())[:80]
            if key in seen: continue
            seen.add(key)
            items.append({"title": title, "source": source, "link": e.get("link"), "time": dt.isoformat(timespec="minutes")})
        time.sleep(0.4)
    cutoff = datetime.now(IST) - timedelta(days=35)
    items = [x for x in items if datetime.fromisoformat(x["time"]) >= cutoff]  # feeds can carry very old items
    items.sort(key=lambda x: x["time"], reverse=True)
    return items


# ---------------------------------------------------------------- tagging and reaction
GENERIC = {"solar", "power", "energy", "bank", "capital", "finance", "life", "motors", "steel", "cement", "paints", "pharma", "hotels",
           "oil", "gas", "infra", "electronics", "chemicals", "insurance", "auto", "foods", "consumer", "money", "lights"}
GENERIC_FIRST = {"bharat", "hindustan", "indian", "national", "state", "union", "general", "tata", "adani", "bajaj", "jsw", "siemens"}
# a match is ignored when followed by these words (a different listed company)
NOT_AFTER = {"l&t": r"(?! finance| technology| tech| mindtree)", "larsen": r"(?! & toubro infotech)", "siemens": r"(?! energy)",
             "tata motors": r"(?! passenger)", "bajaj finance": r"(?!sv| finserv)", "hdfc bank": "", "reliance": r"(?! power| infra| capital| home)",
             "adani ports": "", "sbi": r"(?! life| card| mutual| mf| general)", "hdfc": r"(?! life| amc| ergo)", "icici bank": "", "lic": r"(?! housing)"}
JUNK = re.compile(r"\banthropic\b|\bclaude\b|stock forecast & analyst|share price today|stock price, news, quote|live price chart|balance sheet explained|financial statement analysis|stock price today -", re.I)


def tagger(universe):
    names = {}
    for u in universe:
        if u["g"] != "NIFTY 100": continue
        base = re.sub(r"\b(limited|ltd\.?|corporation|company|industries|india|of|the|and)\b", "", u["n"].lower())
        base = re.sub(r"[^a-z0-9& ]", " ", base).strip()
        base = re.sub(r"\s+", " ", base)
        # skip names that are ordinary words in headlines ("solar stocks", "power shares")
        if len(base) >= 4 and base not in GENERIC and base.split()[0] not in GENERIC_FIRST: names[base] = u["t"]
    names.update(ALIAS)
    pats = sorted(names.items(), key=lambda kv: -len(kv[0]))

    def tag(title):
        t = " " + title.lower() + " "
        cos = []
        for k, sym in pats:
            if re.search(r"(?<![a-z])" + re.escape(k) + r"(?![a-z])" + NOT_AFTER.get(k, ""), t) and sym not in cos: cos.append(sym)
        secs = [s for s, kws in SECTORS.items() if any(k in t for k in kws)]
        mac = [m for m, kws in MACRO.items() if any(re.search(r"(?<![a-z])" + re.escape(k), t) for k in kws)]
        return cos[:4], secs, mac
    return tag


def load_px(t, cal):
    p = PORTAL / "px" / f"{t}.json"
    if not p.exists(): return None
    r = json.loads(p.read_text())
    d = cal[r["s"]: r["s"] + len(r["a"])]
    return dict(zip(d, r["a"]))


def main():
    uni = json.loads((PORTAL / "universe.json").read_text())["series"]
    cal = json.loads((PORTAL / "cal.json").read_text())
    POS, NEG = load_lm()
    POSX, NEGX = set(POS) | set(EXTRA_POS), set(NEG) | set(EXTRA_NEG)
    (DATA / "lexicon.json").write_text(json.dumps({"pos": POS, "neg": NEG, "xpos": EXTRA_POS, "xneg": EXTRA_NEG, "negators": sorted(NEGATORS)}, separators=(",", ":")))

    print("fetching"); fresh = fetch_all(); print(f"  {len(fresh)} headlines in the feeds")
    # Keep an archive: earlier headlines stay (with their scores) for KEEP_DAYS, so the tone history grows over time.
    key = lambda x: re.sub(r"[^a-z0-9]", "", x["title"].lower())[:80]
    old = []
    if (DATA / "news.json").exists():
        try: old = json.loads((DATA / "news.json").read_text(encoding="utf-8"))["items"]
        except Exception: old = []
    cutoff = (datetime.now(IST) - timedelta(days=KEEP_DAYS)).isoformat()
    old = [x for x in old if x["time"] >= cutoff and not JUNK.search(x["title"])]
    seen = {key(x) for x in old}
    new = [x for x in fresh if key(x) not in seen]
    items = sorted(old + new, key=lambda x: x["time"], reverse=True)
    print(f"  {len(new)} new, {len(items)} in the archive")
    print("FinBERT")
    out = []
    if new:
        from transformers import pipeline
        clf = pipeline("text-classification", model="ProsusAI/finbert", top_k=None, truncation=True)
        out = clf([x["title"] for x in new], batch_size=32)
    for x, o in zip(new, out):
        p = {d["label"]: d["score"] for d in o}
        x["fb"] = [round(p.get("positive", 0), 3), round(p.get("negative", 0), 3), round(p.get("neutral", 0), 3)]
        x["s"] = round(p.get("positive", 0) - p.get("negative", 0), 3)
    for x in items:
        ls, hits = lex_score(x["title"], POSX, NEGX)
        x["lm"] = round(ls, 3); x["hits"] = hits

    print("tags and reactions")
    tag = tagger(uni)
    nifty = load_px("NIFTY50", cal)
    cal_set = cal
    pxc = {}

    def ret_on(px, day):
        i = cal_set.index(day)
        a, b = px.get(cal_set[i - 1]), px.get(day)
        return b / a - 1 if a and b else None

    def beta(px, day):
        i = cal_set.index(day)
        rs, rm = [], []
        for k in range(max(1, i - 250), i - 5):
            a, b, ma, mb = px.get(cal_set[k - 1]), px.get(cal_set[k]), nifty.get(cal_set[k - 1]), nifty.get(cal_set[k])
            if a and b and ma and mb: rs.append(b / a - 1); rm.append(mb / ma - 1)
        if len(rs) < 60: return 1.0
        return float(np.cov(rs, rm)[0, 1] / np.var(rm, ddof=1))

    for x in items:
        cos, secs, mac = tag(x["title"])
        x["cos"], x["sec"], x["mac"] = cos, secs, mac
        dt = datetime.fromisoformat(x["time"])
        d0 = dt.date().isoformat()
        # first session that could react: same day if before 15:30 IST, else the next trading day
        after = dt.hour * 60 + dt.minute >= 15 * 60 + 30
        ev = next((d for d in cal_set if (d > d0 if after else d >= d0)), None)
        x["ev"] = ev
        x["rx"] = []; x["mkt"] = None
        if ev is None: continue
        rm = ret_on(nifty, ev)
        x["mkt"] = None if rm is None else round(rm, 5)
        for c in cos:
            if c not in pxc: pxc[c] = load_px(c, cal)
            px = pxc[c]
            if not px or ev not in px: continue
            r = ret_on(px, ev)
            if r is None or rm is None: continue
            b = beta(px, ev)
            # a one-day abnormal move beyond 15% in a NIFTY 100 stock is almost always a split/bonus mismatch in the data
            if abs(r - b * rm) > 0.15: continue
            x["rx"].append([c, round(r, 5), round(r - b * rm, 5), round(b, 2)])

    # daily tone index (headlines by IST date) vs NIFTY return that day and the next
    by = {}
    for x in items: by.setdefault(x["time"][:10], []).append(x["s"])
    daily = []
    for d in sorted(by):
        if d not in nifty: continue
        i = cal.index(d)
        r0 = ret_on(nifty, d)
        r1 = ret_on(nifty, cal[i + 1]) if i + 1 < len(cal) else None
        daily.append([d, round(float(np.mean(by[d])), 3), len(by[d]), None if r0 is None else round(r0, 5), None if r1 is None else round(r1, 5)])

    theme = {}
    for x in items:
        for m in x["mac"]: theme.setdefault(m, []).append(x["s"])
    themes = [[m, round(float(np.mean(v)), 3), len(v), TRANSMISSION[m]] for m, v in theme.items()]
    secs = {}
    for x in items:
        for s in x["sec"]: secs.setdefault(s, []).append(x["s"])
    sectors = [[s, round(float(np.mean(v)), 3), len(v)] for s, v in secs.items()]

    built = datetime.now(IST).isoformat(timespec="minutes")
    (DATA / "news.json").write_text(json.dumps({"built": built, "px_last": cal[-1], "items": items, "daily": daily, "themes": themes, "sectors": sectors},
                                               separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"  {len(items)} items, {sum(1 for x in items if x['rx'])} with a measured stock reaction, {len(daily)} days in the tone index")


if __name__ == "__main__":
    main()
    # Delayed intraday prices ride along with every news run (every 3 hours), so the site has fresh prices during market hours.
    import subprocess
    subprocess.run([sys.executable, "-X", "utf8", str(Path(__file__).resolve().parent / "build_live.py")], env={**os.environ, "LIVE_SOFT": "1"})
