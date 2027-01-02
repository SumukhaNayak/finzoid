"""Company emissions from SEBI BRSR filings (part "climate" of build_insights.py).

Listed companies file a Business Responsibility and Sustainability Report (BRSR) each year as XBRL on NSE.
For every NIFTY 500 company with a filing, this reads Scope 1, 2 and 3 emissions, energy use and the
assurance details for the latest year and the year before, and writes public/data/insights/climate.json.

Units are not consistent between filings: many companies type revenue in rupees crore or lakh while the
unit says rupees, and some give emissions in million tonnes under a tonnes label. The store keeps the values
as filed; derive() checks emissions against non-renewable energy use and revenue against market value and the
company's own reported intensity. When no revenue scale passes, no intensity is computed for that company.
"""
import json
import math
import re
import time
from datetime import datetime
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
OUT = DATA / "insights"
CACHE = ROOT / ".cache-nse"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      "Accept": "application/json,text/html,*/*"}
LIST_URL = "https://www.nseindia.com/api/corporate-bussiness-sustainabilitiy?index=equities"
PARSE_VERSION = 4

FIELDS = {
    "s1": "TotalScope1Emissions", "s2": "TotalScope2Emissions", "s3": "TotalScope3Emissions",
    "int_rep": "TotalScope1AndScope2EmissionsIntensityPerRupeeOfTurnover",
    "turn": "Turnover", "rev": "TotalRevenueOfTheCompany",
    "en_ren": "TotalEnergyConsumedFromRenewableSources", "en_tot": "TotalEnergyConsumedFromRenewableAndNonRenewableSources",
}
TEXT = {
    "assured": "WhetherDetailsOfGreenHouseGasEmissionsAndItsIntensityIsAssuredByAssurer",
    "assurance": "AssuranceSubTypeForDetailsOfGreenHouseGasEmissionsAndItsIntensity",
    "assurer": "NameOfTheExternalAgencyThatUndertookIndependentAssessmentOrEvaluationOrAssuranceForGreenHouseGasEmissionsExplanatoryTextBlock",
    "project": "DoesTheEntityHaveAnyProjectRelatedToReducingGreenHouseGasEmission",
}
SCALES = [1, 1e3, 1e5, 1e6, 1e7]


ENERGY_TJ = {"terajoule": 1, "gigajoule": 1e-3, "megajoule": 1e-6, "kilojoule": 1e-9, "joule": 1e-12, "petajoule": 1e3}


def _num(xml, name, ctx, unit=False):
    m = re.search(r"<in-capmkt:%s\b([^>]*)contextRef=\"%s\"([^>]*)>\s*([-0-9.Ee+]+)\s*<" % (name, ctx), xml)
    if not m:
        return (None, None) if unit else None
    try:
        v = float(m.group(3))
    except ValueError:
        v = None
    if v is not None and not math.isfinite(v):
        v = None
    if unit:
        u = re.search(r'unitRef="([^"]+)"', m.group(1) + m.group(2))
        return v, (u.group(1) if u else None)
    return v


def _emission_scale(s12, fossil_tj):
    """Some filings give emissions in thousand or million tonnes under the same unit label. Scope 1 + 2 per
    terajoule of non-renewable energy used is about 30 to 300 tonnes for real companies (grid power about 200,
    gas 56, coal about 95, cement higher because heating limestone releases CO2). The figure is kept as filed
    when it falls between 3 and 3,000; otherwise the factor of 1,000 or 1,000,000 that brings it nearest 100 is used."""
    if not (s12 and s12 > 0 and fossil_tj and fossil_tj > 0):
        return 1, False
    if 3 <= s12 / fossil_tj <= 3000:
        return 1, True
    best = min((abs(math.log(s12 * k / fossil_tj / 100)), k) for k in (1e3, 1e6))
    ok = 3 <= s12 * best[1] / fossil_tj <= 3000
    return (best[1], True) if ok else (1, False)


def _text(xml, name):
    m = re.search(r"<in-capmkt:%s\b[^>]*>([^<]{0,200})" % name, xml)
    if not m:
        return None
    t = re.sub(r"\s+", " ", m.group(1)).strip()
    return t or None


def _plausible(rev, mcap_cr, s12t):
    """A rupee revenue is kept only if the price-to-sales ratio (when market value is known) is between 0.05 and 100
    and the intensity it gives is between 0.001 and 5,000 tonnes per Rs crore (power plants, the highest, are about 2,000)."""
    if mcap_cr and not (0.05 <= mcap_cr * 1e7 / rev <= 100):
        return False
    if s12t and not (0.001 <= s12t / (rev / 1e7) <= 5000):
        return False
    return True


def _revenue(vals, s12_raw, s12t, mcap_cr):
    """Rupee revenue: the plausible scale that best agrees with the company's own reported intensity; failing that,
    the only plausible scale against market value. Returns (revenue, (field, scale, how)) or (None, None)."""
    cands = []
    for f in ("rev", "turn"):
        v = vals.get(f)
        if v and v > 0:
            cands += [(v * sc, f, sc) for sc in SCALES if _plausible(v * sc, mcap_cr, s12t)]
    if not cands:
        return None, None
    ir = vals.get("int_rep")
    if s12_raw and ir and ir > 0:
        implied = s12_raw / ir
        d, rv, f, sc = min((abs(math.log(rv / implied)), rv, f, sc) for rv, f, sc in cands)
        if d < math.log(1.6):
            return rv, (f, sc, "int")
    if mcap_cr:
        tight = [c for c in cands if 0.1 <= mcap_cr * 1e7 / c[0] <= 15]
        if len({round(math.log10(c[0])) for c in tight}) == 1:
            return tight[0][0], (tight[0][1], tight[0][2], "mcap")
    return None, None


def parse(xml):
    """The values as filed, for this year (cy) and last year (py), plus the assurance details."""
    out = {}
    for yr, ctx in (("cy", "DCYMain"), ("py", "DPYMain")):
        vals = {k: _num(xml, n, ctx) for k, n in FIELDS.items()}
        en_tot, eu = _num(xml, FIELDS["en_tot"], ctx, unit=True)
        en_tj = en_tot * ENERGY_TJ.get((eu or "").lower(), float("nan")) if en_tot else None
        vals["en_tj"] = en_tj if en_tj is not None and math.isfinite(en_tj) else None
        out[yr] = vals
    for k, n in TEXT.items():
        out[k] = _text(xml, n)
    out["assured"] = (out["assured"] or "").lower() == "true"
    return out


def derive(vals, mcap_cr=None):
    """Checked emissions (tonnes), rupee revenue and intensity from the values as filed."""
    s12 = (vals["s1"] or 0) + (vals["s2"] or 0) if (vals["s1"] is not None or vals["s2"] is not None) else None
    ren = vals["en_ren"] / vals["en_tot"] if vals["en_tot"] and vals["en_tot"] > 0 and vals["en_ren"] is not None else None
    en_tj = vals.get("en_tj")
    fossil = en_tj * (1 - min(1.0, max(0.0, ren))) if en_tj and ren is not None else en_tj
    k, k_ok = _emission_scale(s12, fossil)
    if s12 and fossil and not k_ok:
        # often the energy figure has the wrong unit instead: accept a corrected energy unit only if the emissions
        # as filed also give a sensible intensity against revenue
        for m in (1e3, 1e6, 1e9, 1e12, 1e-3, 1e-6):
            if 3 <= s12 / (fossil * m) <= 3000 and _revenue(vals, s12, s12, mcap_cr)[0]:
                en_tj, fossil, k, k_ok = en_tj * m, fossil * m, 1, True
                break
    if s12 and fossil and not k_ok and not (0.003 <= s12 / fossil <= 3e6):
        # no unit makes these emissions fit the energy the company used: leave them out
        return {"s1": None, "s2": None, "s3": None, "rev": None, "en": round(en_tj, 1) if en_tj else None, "units": True}
    rev, how = _revenue(vals, s12, s12 * k if s12 is not None else None, mcap_cr)
    sc = lambda v: None if v is None else round(v * k, 2)
    y = {"s1": sc(vals["s1"]), "s2": sc(vals["s2"]), "s3": sc(vals["s3"]), "rev": round(rev) if rev else None,
         "en": round(en_tj, 1) if en_tj else None}
    if rev and s12 is not None:
        y["int"] = round(s12 * k / (rev / 1e7), 3)  # tonnes CO2e per rupee crore of revenue
    if ren is not None:
        y["ren"] = round(min(1.0, max(0.0, ren)), 4)
    if k != 1:
        y["k"] = k  # emissions were multiplied by this factor
    if not k_ok:
        y["unchecked"] = True  # no energy figure to check the emission units against
    if how:
        y["scale"] = how
    return y


def build_climate():
    uni = json.loads((DATA / "portal" / "universe.json").read_text(encoding="utf-8"))["series"]
    uni = {u["t"]: u for u in uni if u["g"] in ("NIFTY 100", "NIFTY 500")}
    fp = OUT / "fund.json"
    fund = json.loads(fp.read_text(encoding="utf-8"))["rows"] if fp.exists() else {}
    s = requests.Session()
    s.headers.update(UA)
    r = s.get(LIST_URL, timeout=40)
    r.raise_for_status()
    rows = r.json()
    rows = rows["data"] if isinstance(rows, dict) else rows
    # the latest filing for each company (a revision replaces the first filing)
    latest = {}
    for x in rows:
        sym = x.get("symbol")
        if sym not in uni or not x.get("xbrlFile"):
            continue
        key = (x.get("fyTo") or 0, x.get("submissionDate") or "")
        if sym not in latest or key > latest[sym][0]:
            latest[sym] = (key, x)
    store_p = CACHE / "brsr_store.json"
    store = json.loads(store_p.read_text(encoding="utf-8")) if store_p.exists() else {}
    got = 0
    for sym, (_, x) in sorted(latest.items()):
        url = x["xbrlFile"]
        old = store.get(sym)
        if old and old.get("url") == url and old.get("v") == PARSE_VERSION:
            continue
        try:
            xr = s.get(url, timeout=60)
            if xr.status_code != 200 or len(xr.content) < 2000:
                print("climate skip", sym, xr.status_code)
                continue
            p = parse(xr.content.decode("utf-8", "ignore"))
        except Exception as e:
            print("climate skip", sym, e)
            continue
        store[sym] = {"url": url, "v": PARSE_VERSION, "pdf": x.get("attachmentFile"), "filed": x.get("submissionDate"),
                      "fy": "%s-%s" % (x.get("fyFrom"), str(x.get("fyTo"))[-2:]), **p}
        got += 1
        time.sleep(0.4)
    CACHE.mkdir(exist_ok=True)
    store_p.write_text(json.dumps(store, separators=(",", ":")), encoding="utf-8")

    out_rows = {}
    for sym, d in store.items():
        if sym not in uni:
            continue
        mc = fund.get(sym, {}).get("mcap")
        cy, py = derive(d["cy"], mc), derive(d["py"], mc)
        if (cy.get("s1") is None and cy.get("s2") is None) and not cy.get("units"):
            continue
        # a figure more than three times (or under a third of) last year's is more often a change of unit than a real change
        flag = "units" if cy.get("units") else None
        if not flag and cy.get("int") and py.get("int") and not (1 / 3 <= cy["int"] / py["int"] <= 3):
            flag = "jump"
        out_rows[sym] = {"n": uni[sym]["n"], "sec": uni[sym]["s"], "g": uni[sym]["g"], "fy": d["fy"], "filed": d["filed"],
                         "cy": {k: v for k, v in cy.items() if k != "scale"}, "py": {k: v for k, v in py.items() if k != "scale"},
                         "assured": d["assured"], "assurance": d["assurance"], "assurer": d["assurer"], "project": d["project"],
                         "xbrl": d["url"], "pdf": d["pdf"], **({"flag": flag} if flag else {})}
    # sector medians of intensity, for the peer comparison
    by_sec = {}
    for sym, v in out_rows.items():
        if v["cy"].get("int") is not None and not v.get("flag"):
            by_sec.setdefault(v["sec"], []).append(v["cy"]["int"])
    med = {}
    for sec, xs in by_sec.items():
        xs = sorted(xs)
        n = len(xs)
        med[sec] = {"n": n, "med": round(xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2, 3)}
    for sym, v in out_rows.items():
        i = v["cy"].get("int")
        xs = sorted(by_sec.get(v["sec"], []))
        if i is not None and len(xs) >= 3 and not v.get("flag"):
            v["rank"] = [sum(1 for t in xs if t < i) + 1, len(xs)]  # 1 = lowest intensity in its sector
    if len(out_rows) < 0.5 * len(latest):
        print("climate: too few rows", len(out_rows), "of", len(latest), "keeping the last file")
        return
    out = {"built": datetime.now().isoformat(timespec="minutes"),
           "source": "SEBI Business Responsibility and Sustainability Reports (BRSR) filed on NSE, XBRL version",
           "unit": "tonnes CO2e; intensity is Scope 1 + 2 tonnes per rupee crore of revenue", "sectors": med, "rows": out_rows}
    (OUT / "climate.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print("climate new", got, "companies", len(out_rows), "with intensity", sum(1 for v in out_rows.values() if v["cy"].get("int") is not None))


if __name__ == "__main__":
    build_climate()
