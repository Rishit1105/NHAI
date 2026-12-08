"""The bill of quantities for the synthetic DPR packages.

Quantities follow from the corridor's synthetic design (cross sections, crust, structures), so they can be derived again
from the other documents. Rates are indicative and made up. A few errors are seeded; `boq_key.json` records them.
Uses its own random stream.
"""
from __future__ import annotations

import random

HEADS = ["Site Clearance and Dismantling", "Earthwork", "Granular and Bituminous Pavement", "Rigid Pavement", "Culverts", "Bridges",
         "Grade Separated Structures", "Drainage and Protective Works", "Junctions", "Road Furniture and Road Safety",
         "Toll Plaza and Facilities", "Miscellaneous"]
SHORT = ["Clearing", "Earthwork", "Pavement", "Rigid", "Culverts", "Bridges", "GSS", "Drainage", "Junctions", "Furniture", "Toll Plaza", "Misc"]
DEFECTS = ("amount", "total", "recap", "duplicate", "quantity", "rate", "unit", "rate_diff", "no_rate")
RULE = {"amount": "CST-04", "total": "CST-05", "recap": "CST-05", "duplicate": "CST-06", "quantity": "CST-07", "rate": "CST-08", "unit": "CST-09",
        "rate_diff": "CST-10", "no_rate": "CST-12"}
TACK = "Providing and applying tack coat with bitumen emulsion"
PCC = "Plain cement concrete M15 in levelling course"


def write_sheets(wb, boq: dict):
    for b in boq["bills"]:
        s = wb.create_sheet(b["sheet"])
        s.append(["Item", "Description", "Unit", "Quantity", "Rate (Rs.)", "Amount (Rs.)"])
        for it in b["items"]:
            s.append([it[k] for k in ("code", "desc", "unit", "qty", "rate", "amount")])
        s.append([None, "Total carried to RECAP", None, None, None, b["total"]])
        s.column_dimensions["B"].width = 60
        for c in "DEF":
            s.column_dimensions[c].width = 18


def make(d, seed: str | None = None) -> dict:
    r = random.Random(seed or f"boq::{d.cid}")
    L, lanes = d.L, d.p["lanes"]
    w_open = 2 * (lanes / 2 * 3.5 + 2.0)
    flex = rigid = 0.0
    for t in d.tcs:
        a = t["length"] * (w_open + (2.0 if t["tcs"] == "TCS-7B" else 0))
        if t["tcs"] == "TCS-13A":
            rigid += a
        else:
            flex += a
    sv = sum((x["lhs"] or 0) + (x["rhs"] or 0) for x in d.service) * 7.0
    fly = sum(f["n"] * f["span"] for f in d.flyovers)
    major = sum(m["n"] * m["span"] for m in d.major)
    minor = sum(m["n"] * m["span"] for m in d.minor)
    nbox, npipe = len(d.new_box) + len(d.recon_box), len(d.pipe)
    f, g = d.flex, d.rigid
    deck = 90000 * w_open
    layers = lambda where, area, i: [(f"{n}, {where}", "cum", area * f[k][i] / 1000, rt) for n, k, rt in (    # noqa: E731
        ("Granular sub-base", "GSB", 1900), ("Wet mix macadam base", "Reinforced WMM", 2250), ("Dense bituminous macadam", "DBM", 8400), ("Bituminous concrete", "BC", 9600))]
    bills = [
        [("Clearing and grubbing road land", "sqm", L * 60, 9), ("Dismantling existing bituminous pavement", "cum", L * 2.4, 420), ("Felling of trees, girth 300 to 600 mm", "nos", L / 12, 900)],
        [("Embankment with approved borrow material", "cum", L * (w_open + 20) * 2.2, 330), ("Subgrade with selected soil", "cum", L * (w_open + 6) * 0.5, 390),
         ("Roadway excavation in soil", "cum", L * 9, 140)],
        [*layers("main carriageway", flex, 0), ("Providing and applying prime coat with bitumen emulsion", "sqm", flex, 48), (TACK, "sqm", flex * 2, 14), *(layers("service roads", sv, 1) if sv else [])],
        [*([("Dry lean concrete, main carriageway under flyovers", "cum", rigid * g["DLC"][0] / 1000, 4600),
            ("Pavement quality concrete M40, main carriageway under flyovers", "cum", rigid * g["PQC"][0] / 1000, 8900)] if rigid else []),
         ("Pavement quality concrete M40, toll plaza", "cum", 3200, 8900), ("Dry lean concrete, toll plaza", "cum", 1600, 4600)],
        [*([("RCC box culvert, complete", "nos", nbox, 6200000)] if nbox else []), *([("Pipe culvert 1200 mm dia NP-4, complete", "nos", npipe, 1450000)] if npipe else []),
         (PCC, "cum", nbox * 46 + npipe * 12 + 20, 6300), ("Desilting of existing culverts", "cum", 35 * nbox + 40, 260)],
        [*([("Major bridges, sub and superstructure", "m", major, deck)] if major else []), *([("Minor bridges, sub and superstructure", "m", minor, deck * 0.8)] if minor else []),
         (PCC, "cum", (major + minor) * 3 + 30, 6300), ("Strip seal expansion joints", "m", (len(d.major) * 4 + len(d.minor) * 2 + 2) * w_open, 16500)],
        [*([("Flyover, sub and superstructure", "m", fly, deck)] if fly else []), *([("Vehicular underpass (VUP), complete", "nos", len(d.vup), 62000000)] if d.vup else []),
         *([("Light vehicular underpass (LVUP), complete", "nos", len(d.lvup), 38000000)] if d.lvup else []),
         *([("Pedestrian underpass (PUP), complete", "nos", len(d.pup), 21000000)] if d.pup else []),
         ("Reinforced soil retaining wall", "sqm", (len(d.vup) + len(d.lvup) + len(d.pup) + len(d.flyovers)) * 4200 + 100, 6100)],
        [("RCC lined drain", "m", L * 0.55, 4300), ("Turfing of embankment slopes", "sqm", L * 11, 42), ("Stone pitching on slopes", "cum", L * 0.3, 2600)],
        [("Improvement of minor junctions, complete", "nos", round(L / 2500) + 2, 900000), ("Interlocking concrete paver blocks", "sqm", L * 0.5 + 900, 980), (TACK, "sqm", L * 0.7, 14)],
        [("Median kerb with kerb channel", "m", 2 * L, 640), ("Metal beam crash barrier, W type", "m", L * 0.9, 4200), ("Thermoplastic road marking", "sqm", L * 1.4, 720),
         ("Kilometre stones", "nos", L / 1000 * 2, 4200), ("Retro-reflective sign boards", "nos", L / 120, 16500)],
        [("Toll lane with canopy and ETC equipment, complete", "nos", lanes * 2 + 4, 9500000), ("Toll plaza administration building", "sqm", 1200, 32000)],
        [("Highway lighting poles, complete", "nos", L / 90, 68000), ("Tree plantation with three years' care", "nos", L / 5, 1150), ("Advanced traffic management system", "km", L / 1000, 5200000)],
    ]
    nominal: dict = {}
    out = []
    for b, (head, short, items) in enumerate(zip(HEADS, SHORT, bills), 1):
        rows = []
        for k, (desc, unit, q, rt) in enumerate(items, 1):
            q = float(max(1, round(q))) if unit == "nos" else round(q, 1)
            rate = nominal.setdefault(desc, round(rt * r.uniform(0.94, 1.06), 2 if rt < 100 else 0))
            rows.append({"code": f"{b}.{k:02d}", "desc": desc, "unit": unit, "qty": q, "rate": rate})
        out.append({"no": str(b), "head": head, "sheet": f"Bill-{b} {short}", "items": rows})
    # -- seeded errors, each in a bill (or on an item) of its own
    q = d.p["quality"]
    seeded = [k for k in DEFECTS if r.random() < 1.0 - q]
    if getattr(d, "revised", False):
        seeded = [k for k in seeded if k != ("recap" if "recap" in seeded else "total")]     # the last one, so the others stay put
    key = []
    used: set = set()

    def note(kind, b, code=None):
        key.append({"defect": kind, "rule": RULE[kind], "sheet": out[b]["sheet"], "code": code})

    def take(desc=None, bill=None):
        cand = [(b, i) for b, x in enumerate(out) for i, it in enumerate(x["items"]) if (b, i) not in used and (bill is None or b == bill)
                and (it["desc"] == desc if desc else it["desc"] not in (TACK, PCC) and it["unit"] != "nos" and "carriageway" not in it["desc"])]
        c = r.choice(cand)
        used.add(c)
        return c

    if "quantity" in seeded:
        b, i = take(r.choice(["Bituminous concrete, main carriageway", "Median kerb with kerb channel"]))
        out[b]["items"][i]["qty"] = round(out[b]["items"][i]["qty"] * 0.7, 1)
        note("quantity", b, out[b]["items"][i]["code"])
    if "rate_diff" in seeded:
        b, i = take(TACK, 8)
        out[b]["items"][i]["rate"] = round(out[b]["items"][i]["rate"] * 1.4, 2)
        note("rate_diff", b, out[b]["items"][i]["code"])
    if "rate" in seeded:
        b, i = take(r.choice(["Metal beam crash barrier, W type", "Thermoplastic road marking", "Embankment with approved borrow material"]))
        out[b]["items"][i]["rate"] = round(out[b]["items"][i]["rate"] * r.choice([0.1, 10]), 2)
        note("rate", b, out[b]["items"][i]["code"])
    if "unit" in seeded:
        b, i = take("Subgrade with selected soil")
        out[b]["items"][i]["unit"] = "sqm"
        note("unit", b, out[b]["items"][i]["code"])
    if "no_rate" in seeded:
        b, i = take("Turfing of embankment slopes")
        out[b]["items"][i]["rate"] = None
        note("no_rate", b, out[b]["items"][i]["code"])
    if "duplicate" in seeded:
        b, i = take()
        it = out[b]["items"][i]
        new = {**it, "code": f"{b + 1}.{len(out[b]['items']) + 1:02d}", "desc": f"{it['desc']} (incl. all labour)" if r.random() < 0.5 else it["desc"]}
        out[b]["items"].append(new)
        used.add((b, len(out[b]["items"]) - 1))
        note("duplicate", b, new["code"])
    for x in out:
        for it in x["items"]:
            it["amount"] = round(it["qty"] * it["rate"], 2) if it["rate"] else None
    if "amount" in seeded:
        b, i = take()
        out[b]["items"][i]["amount"] = round(out[b]["items"][i]["amount"] * r.choice([0.9, 1.1]), 2)
        note("amount", b, out[b]["items"][i]["code"])
    free = [b for b in range(len(out))]
    r.shuffle(free)
    for x in out:
        x["total"] = round(sum(it["amount"] or 0 for it in x["items"]), 2)
        x["recap"] = None
    if "total" in seeded:
        b = free.pop()
        out[b]["total"] = round(out[b]["total"] * 1.015, 2)
        note("total", b)
    if "recap" in seeded:
        b = free.pop()
        out[b]["recap"] = round(out[b]["total"] * 0.97)
        note("recap", b)
    for x in out:
        x["recap"] = x["recap"] or round(x["total"])
    return {"bills": out, "defects": key}
