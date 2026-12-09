"""CST-04 to CST-12: the bill of quantities, item by item and against the rest of the DPR."""
from __future__ import annotations

import re
from collections import defaultdict

from rapidfuzz import fuzz

from .engine import _ev, check, emit, inr, rule
from .packs import param, rate_range, sor

def MANY():
    return int(param("boq.group_after"))     # past this many findings of one kind in a sheet, they are reported as one

# Screening ranges for rates, in rupees. Deliberately wide, set by PRAMAAN from general knowledge: NOT a schedule of rates.
# (item, what its description says, units it can be measured in, unit the range is for, low, high)
RATES = [
    ("Bituminous concrete", r"bituminous concrete", {"cum", "t"}, "cum", 6000, 14000),
    ("Dense bituminous macadam", r"dense (graded )?bituminous macadam|\bDBM\b", {"cum", "t"}, "cum", 5500, 13000),
    ("Wet mix macadam", r"wet mix macadam|\bWMM\b", {"cum"}, "cum", 1200, 4500),
    ("Granular sub-base", r"granular sub-?\s?base|\bGSB\b", {"cum"}, "cum", 900, 3800),
    ("Pavement quality concrete", r"pavement quality concrete|\bPQC\b", {"cum"}, "cum", 5500, 14000),
    ("Dry lean concrete", r"dry lean c(oncrete|ement)|\bDLC\b", {"cum"}, "cum", 2500, 7500),
    ("Embankment", r"embankment.*(borrow|material|earth|soil|fill)", {"cum"}, "cum", 120, 800),
    ("Subgrade", r"\bsub-?\s?grade\b.*(soil|material|earth)", {"cum"}, "cum", 150, 900),
    ("Prime coat", r"prime coat", {"sqm"}, "sqm", 15, 90),
    ("Tack coat", r"tack coat", {"sqm"}, "sqm", 5, 40),
    ("Kerb", r"\bkerb\b", {"m"}, "m", 200, 1800),
    ("Metal beam crash barrier", r"metal beam crash barrier", {"m"}, "m", 2000, 9000),
    ("Thermoplastic marking", r"thermoplastic", {"sqm"}, "sqm", 400, 1500),
    ("Lined drain", r"lined drain", {"m"}, "m", 1200, 14000),
    ("Reinforced soil wall", r"reinforced (soil|earth).*wall", {"sqm"}, "sqm", 3000, 13000),
    ("Reinforcement steel", r"reinforcement.*(steel|bars?)|HYSD|\bTMT\b", {"t"}, "t", 50000, 130000),
]
NOT_SUPPLY = re.compile(r"dismantl|scarif|milling|removal|demolish", re.I)
def COST_PER_SQM():
    return tuple(param("boq.cost_per_sqm"))    # civil cost per m² of main carriageway, rupees; a screening range set by PRAMAAN


def bills(ctx) -> list[dict]:
    return ctx.get("cost_estimate", "boq", default=[]) or []


def ev(ctx, b, it=None, keys=("amount",), label=None):
    f = ctx.get("cost_estimate", "file")
    if it is None:
        cell, text = b["total"]["cell"], f"Total = {b['total']['value']:,.2f}"
    else:
        cell = ", ".join(it["cells"][k] for k in keys)
        text = " | ".join(str(it[k]) for k in ("code", "desc", "unit", "qty", "rate", "amount") if it[k] is not None)
    return {"doc": "cost_estimate", "doc_title": str(f).rsplit(".", 1)[0], "file": f, "page": None, "sheet": b["sheet"], "cell": cell, "table": f"Workbook sheet '{b['sheet']}'",
            "row_text": text, "boxes": [], "label": label or (f"{b['sheet']}, item {it['code']}" if it and it["code"] else b["sheet"])}


def name(it):
    return f"item {it['code']} ({it['desc'][:70]})" if it["code"] else f"'{it['desc'][:80]}'"


def rs(v):
    return f"₹{v:,.2f}".replace(".00", "")


def close(a, b, tol=1.0):
    return abs(a - b) <= max(tol, 1e-4 * abs(b))


def by_sheet(hits, one, many):
    """emit one finding per hit, or one per sheet when there are many. hits: [(bill, item, ...)]"""
    groups = defaultdict(list)
    for h in hits:
        groups[h[0]["sheet"]].append(h)
    for hs in groups.values():
        if len(hs) <= MANY():
            for h in hs:
                one(*h)
        else:
            many(hs[0][0], hs)


@rule("CST-04", "BOQ item arithmetic", "cost", "DATA-INTEGRITY", "On every BOQ item, quantity × rate equals the stated amount.")
def cst04(ctx, r):
    hits = [(b, i) for b in bills(ctx) for i in b["items"]
            if i["rate"] is not None and i["amount"] is not None and not check(ctx, r, close(i["amount"], i["qty"] * i["rate"]))]

    def one(b, i):
        calc = i["qty"] * i["rate"]
        emit(ctx, r, "Major" if abs(calc - i["amount"]) > 1e6 else "Minor", f"{b['sheet']}: amount of {name(i)} is not quantity × rate",
             f"{i['qty']:,g} {i['unit']} at {rs(i['rate'])} is {rs(calc)}, but {name(i)} states {rs(i['amount'])}, a difference of {rs(abs(i['amount'] - calc))}.",
             [ev(ctx, b, i, ("amount", "qty", "rate"))], extracted=round(i["amount"]), expected=round(calc), action="Recompute the item, and the totals that include it.")

    def many(b, hs):
        d = sum(abs(i["amount"] - i["qty"] * i["rate"]) for _, i in hs)
        emit(ctx, r, "Major", f"{b['sheet']}: {len(hs)} items whose amount is not quantity × rate", f"On {len(hs)} items of sheet '{b['sheet']}' the amount is not quantity × rate. The differences total {rs(d)}.",
             [ev(ctx, b, i, ("amount", "qty", "rate")) for _, i in hs[:8]], extracted=f"{len(hs)} items", expected="0 items", action="Recompute the sheet.")
    by_sheet(hits, one, many)


@rule("CST-05", "BOQ totals at every level", "cost", "NHAI-COST", "Items add up to their bill's total, and each bill's total is the sub-estimate in the abstract.")
def cst05(ctx, r):
    subs = ctx.get("cost_estimate", "subestimates", default={}) or {}
    for b in bills(ctx):
        t = b["total"]
        if t is None:
            continue
        if not b["unread"] and not check(ctx, r, close(t["value"], b["sum"], 10)):
            emit(ctx, r, "Major", f"{b['sheet']}: items do not add up to the total",
                 f"The {len(b['items'])} items of sheet '{b['sheet']}' add up to {rs(b['sum'])} but its total is stated as {rs(t['value'])}, a difference of {rs(abs(t['value'] - b['sum']))}.",
                 [ev(ctx, b)], extracted=round(t["value"]), expected=round(b["sum"]), action="Correct the total, checking for hidden or hard-typed rows.")
        s = subs.get(b["no"])
        if s and s["amount"] is not None and not check(ctx, r, close(s["amount"], t["value"], 10)):
            emit(ctx, r, "Major", f"Sub-estimate {b['no']} in the abstract is not the total of {b['sheet']}",
                 f"The abstract carries {rs(s['amount'])} for sub-estimate {b['no']} ({s['label']}). The bill itself totals {rs(t['value'])}, a difference of {rs(abs(s['amount'] - t['value']))}.",
                 [_ev(s["ev"], "Abstract", s["amount"]), ev(ctx, b, label="Bill total")], extracted=round(s["amount"]), expected=round(t["value"]),
                 action="Relink the abstract to the bill total.")


def _same_words(a, b):
    """near-identical wording, with every number in it equal: 'M30 slab' and 'M35 slab' are different items"""
    nums = lambda t: sorted(re.findall(r"\d+(?:\.\d+)?", t))      # noqa: E731
    a, b = a.lower(), b.lower()
    if nums(a) != nums(b):
        return False
    strip = lambda t: re.sub(r"\((incl|including)[^)]*\)|\bcomplete\b|[^\w\s]", " ", t)      # noqa: E731
    return fuzz.token_sort_ratio(strip(a), strip(b), processor=str.strip) >= 92


@rule("CST-06", "Items counted twice", "cost", "DATA-INTEGRITY",
      "No two items have the same work, unit and quantity; within one bill, none repeats another's wording.")
def cst06(ctx, r):
    all_items = [(b, i) for b in bills(ctx) for i in b["items"]]
    by_unit = defaultdict(list)
    for b, i in all_items:
        check(ctx, r, True)
        by_unit[i["unit_std"] or i["unit"].lower()].append((b, i))
    for group in by_unit.values():
        for x, (b1, i1) in enumerate(group):
            for b2, i2 in group[:x]:
                same_qty = i1["qty"] > 1 and abs(i1["qty"] - i2["qty"]) <= 1e-3 * i1["qty"]
                exact = b1 is b2 and i1["desc"].lower() == i2["desc"].lower()
                if not (same_qty or exact) or not _same_words(i1["desc"], i2["desc"]):
                    continue
                ctx.passed[r.id] -= 1
                cost = min(i1["amount"] or 0, i2["amount"] or 0)
                emit(ctx, r, "Major" if same_qty else "Minor", f"{b1['sheet']}: {name(i1)} looks counted twice",
                     f"{name(i1)[0].upper() + name(i1)[1:]} in '{b1['sheet']}' and {name(i2)} in '{b2['sheet']}' describe the same work in {i1['unit']}"
                     + (f", with the same quantity of {i1['qty']:,g}. If one is a repeat, the estimate is overstated by {rs(cost)}." if same_qty
                        else f", with quantities {i2['qty']:,g} and {i1['qty']:,g}."),
                     [ev(ctx, b1, i1, ("desc", "qty", "amount")), ev(ctx, b2, i2, ("desc", "qty", "amount"))], extracted="2 entries", expected="1 entry",
                     action="Delete the repeat, or word the items so that their different scope is clear.", confidence=0.85 if same_qty else 0.7)
                break


def _areas(ctx):
    """flexible and rigid main-carriageway area (m²) from Schedule B's cross sections, or None"""
    wo, wb = ctx.get("schedule_b", "paved_width_open", "value"), ctx.get("schedule_b", "paved_width_builtup", "value")
    rows = ctx.get("schedule_b", "tcs", default=[]) or []
    if not wo or not rows:
        return None
    st = ctx.get("schedule_b", "rigid_stretches", default=[]) or []
    flex = rigid = 0.0
    for t in rows:
        a = (t["to"] - t["from"]) * (wb if wb and "built-up" in (t.get("desc") or "").lower() else wo)
        mid = (t["from"] + t["to"]) / 2
        if any(s["from"] <= mid <= s["to"] for s in st):
            rigid += a
        else:
            flex += a
    return flex, rigid


def _quantities(ctx):
    """(what, item pattern, unit, expected, below, above, how it was worked out, evidence)"""
    sb = lambda k: ctx.get("schedule_b", k, default=[]) or []      # noqa: E731
    out = []
    ar = _areas(ctx)
    main = r"main carriage|\bMCW\b"
    if ar:
        for names, pat, up in ((("BC",), r"bituminous concrete", 1.1), (("DBM",), r"dense (graded )?bituminous macadam|\bDBM\b", 1.1),
                               (("Reinforced WMM", "WMM"), r"wet mix macadam|\bWMM\b", 1.35), (("GSB",), r"granular sub-?\s?base|\bGSB\b", 1.35)):
            v = next((x for n in names if (x := ctx.get("dpr_main", "pavement_flexible", n)) and x.get("mcw")), None)
            if v:
                out.append((f"{names[-1]} on the main carriageway", rf"(?=.*(?:{pat}))(?=.*(?:{main}))(?!.*flyover)", "cum", ar[0] * v["mcw"] / 1000, 0.9, up,
                            f"{v['mcw']:g} mm over {ar[0]:,.0f} m² of flexible main carriageway (Schedule B lengths and widths)", [v["ev"], sb("tcs")[0]["ev"]]))
        # subgrade runs under the whole formation, so it may be up to 60 % more than the paved area needs; never less
        v = ctx.get("dpr_main", "pavement_flexible", "Subgrade")
        if v and v.get("mcw"):
            out.append(("Subgrade", r"\bsub-?\s?grade\b", "cum", (ar[0] + ar[1]) * v["mcw"] / 1000, 0.95, 1.6,
                        f"{v['mcw']:g} mm under {ar[0] + ar[1]:,.0f} m² of main carriageway (Schedule B); the formation is wider, so up to 60 % more is accepted",
                        [v["ev"], sb("tcs")[0]["ev"]]))
        for n, pat in (("PQC", r"pavement quality concrete|\bPQC\b"), ("DLC", r"dry lean|\bDLC\b")):
            v = ctx.get("dpr_main", "pavement_rigid", n)
            if v and v.get("mcw") and ar[1]:
                out.append((f"{n} on the main carriageway", rf"(?=.*(?:{pat}))(?=.*(?:{main}))", "cum", ar[1] * v["mcw"] / 1000, 0.9, 1.1,
                            f"{v['mcw']:g} mm over {ar[1]:,.0f} m² of rigid main carriageway (Schedule B)", [v["ev"]]))
    ext = ctx.get("schedule_b", "extent")
    if ext and ext.get("to"):
        n = ext["to"] - ext["from"]
        out.append(("Median kerb", r"median.*kerb|kerb.*median", "m", 2 * n, 0.9, 1.1, f"both sides of the median over {n:,.0f} m", [ext["ev"]]))
    boxes = [x for x in sb("new_box_culverts") + sb("recon_culverts") if x["kind"] == "Box"]
    for what, pat, rows in (("Box culverts", r"box culvert", boxes), ("Pipe culverts", r"pipe culvert", sb("new_pipe_culverts")), ("LVUPs", r"\bLVUP\b", sb("lvup")),
                            ("VUPs", r"(?<!l)\bVUP\b", sb("vup")), ("PUPs", r"\bPUP\b", sb("pup"))):
        if rows:
            out.append((what, pat, "nos", float(len(rows)), 1, 1, f"{len(rows)} listed in Schedule B", [rows[0]["ev"]]))
    for what, pat, rows, k in (("Flyover length", r"flyover.*(structure|complete)", sb("flyovers"), "span_sum"), ("Major bridge length", r"major bridge", sb("new_major_bridges"), "total_length"),
                               ("Minor bridge length", r"minor bridge", sb("new_minor_bridges") + sb("recon_bridges"), "total_length")):
        if rows and all(x.get(k) for x in rows):
            n = sum(x[k] for x in rows)
            out.append((what, pat, "m", n, 0.95, 1.1, f"{len(rows)} structure(s) totalling {n:g} m in Schedule B", [rows[0]["ev"]]))
    return out


@rule("CST-07", "BOQ quantities worked out again", "cost", "SCH-CONSIST",
      "Pavement layers, subgrade, kerb, culverts, underpasses, bridges and flyovers: the billed quantity against one worked out from Schedule B and the DPR.")
def cst07(ctx, r):
    items = [(b, i) for b in bills(ctx) for i in b["items"]]
    for what, pat, unit, want, lo, hi, how, evs in _quantities(ctx):
        hits = [(b, i) for b, i in items if i["unit_std"] == unit and re.search(pat, i["desc"], re.I)]
        if not hits or want <= 0:
            continue
        got = sum(i["qty"] for _, i in hits)
        if check(ctx, r, lo * want - 1e-6 <= got <= hi * want + 1e-6):
            continue
        d = got - want
        money = sum((i["rate"] or 0) * i["qty"] for _, i in hits) / got * abs(d) if got else 0
        emit(ctx, r, "Major", f"{what}: BOQ has {got:,.0f} {unit}, the design needs about {want:,.0f}",
             f"The BOQ bills {got:,.1f} {unit} for {what}. Worked out again from the DPR ({how}) it is about {want:,.1f} {unit}: the BOQ is "
             f"{abs(d) / want * 100:.0f}% {'short' if d < 0 else 'over'}, worth about {inr(money)} at the billed rate.",
             [ev(ctx, b, i, ("qty",)) for b, i in hits[:4]] + [_ev(e, "Basis") for e in evs], extracted=f"{got:,.0f} {unit}", expected=f"{want:,.0f} {unit}",
             action="Check the measurement sheets behind this quantity, and correct the BOQ or the design document.", confidence=0.9 if unit == "nos" else 0.8)


def _band(it):
    if NOT_SUPPLY.search(it["desc"]):
        return None
    return next((x for x in RATES if re.search(x[1], it["desc"], re.I)), None)


@rule("CST-08", "BOQ rates within a plausible range", "cost", "DATA-INTEGRITY",
      "Rates of common items fall within a wide screening range. The ranges are PRAMAAN's own, not a schedule of rates.")
def cst08(ctx, r):
    for b in bills(ctx):
        for i in b["items"]:
            x = _band(i)
            if not x or not i["rate"] or i["unit_std"] != x[3]:
                continue
            label, _, _, unit, lo, hi = x
            lo, hi = rate_range(label, lo, hi)     # an office's rule pack may set its own range
            if check(ctx, r, lo <= i["rate"] <= hi):
                continue
            far = i["rate"] < lo / 2 or i["rate"] > hi * 2
            emit(ctx, r, "Major" if far else "Minor", f"{b['sheet']}: rate of {name(i)} is unusually {'low' if i['rate'] < lo else 'high'}",
                 f"{name(i)[0].upper() + name(i)[1:]} is priced at {rs(i['rate'])} per {i['unit']}. {label} is usually {rs(lo)} to {rs(hi)} per {unit}; this is a screening range "
                 "set by PRAMAAN, not a schedule of rates.", [ev(ctx, b, i, ("rate",))], extracted=f"{rs(i['rate'])} per {unit}", expected=f"{rs(lo)} to {rs(hi)} (screening range)",
                 action="Check the rate against the State schedule of rates and the rate analysis.", confidence=0.8 if far else 0.6)


@rule("CST-09", "BOQ units fit the item", "cost", "DATA-INTEGRITY", "Common items are measured in a unit that fits them: concrete by volume, kerb by length.")
def cst09(ctx, r):
    for b in bills(ctx):
        for i in b["items"]:
            x = _band(i)
            if not x or not i["unit_std"] or i["unit_std"] == "ls" or check(ctx, r, i["unit_std"] in x[2]):
                continue
            emit(ctx, r, "Major", f"{b['sheet']}: {name(i)} is measured in {i['unit']}",
                 f"{name(i)[0].upper() + name(i)[1:]} is measured in {i['unit']}. {x[0]} is normally measured in {' or '.join(sorted(x[2]))}, so the quantity or the rate may be wrong.",
                 [ev(ctx, b, i, ("unit", "qty", "rate"))], extracted=i["unit"], expected=" or ".join(sorted(x[2])), action="Confirm the unit, quantity and rate together.", confidence=0.85)


@rule("CST-10", "One item, one rate", "cost", "DATA-INTEGRITY", "An item that appears in several bills with the same wording and unit has the same rate.")
def cst10(ctx, r):
    groups = defaultdict(list)
    for b in bills(ctx):
        for i in b["items"]:
            if i["rate"]:
                groups[(i["desc"].lower(), i["unit_std"] or i["unit"])].append((b, i))
    for g in groups.values():
        if len(g) < 2:
            continue
        lo, hi = min(g, key=lambda x: x[1]["rate"]), max(g, key=lambda x: x[1]["rate"])
        a, z = lo[1]["rate"], hi[1]["rate"]
        if check(ctx, r, z <= a * 1.01):
            continue
        emit(ctx, r, "Minor", f"'{hi[1]['desc'][:70]}' is priced at {rs(a)} and {rs(z)}",
             f"The same item, '{hi[1]['desc']}' ({hi[1]['unit']}), is {rs(a)} in '{lo[0]['sheet']}' and {rs(z)} in '{hi[0]['sheet']}', {(z / a - 1) * 100:.0f}% more.",
             [ev(ctx, *hi, ("rate",)), ev(ctx, *lo, ("rate",))], extracted=rs(z), expected=rs(a), action="Use one analysed rate, or word the items so that their different scope is clear.", confidence=0.85)


@rule("CST-11", "Cost per km", "cost", "NHAI-COST", "Civil cost per km and per m² of main carriageway, against a wide screening range set by PRAMAAN, not an NHAI norm.")
def cst11(ctx, r):
    t, e, w = ctx.get("cost_estimate", "totals", "civil"), ctx.get("schedule_b", "extent"), ctx.get("schedule_b", "paved_width_open", "value")
    if not t or not e or not w or not e.get("to") or e["to"] <= e["from"]:
        return
    n = e["to"] - e["from"]
    v = t["amount"] / (n * w)
    lo, hi = COST_PER_SQM()
    if not check(ctx, r, lo <= v <= hi):
        emit(ctx, r, "Advisory", f"Civil cost of {inr(t['amount'] / n * 1000)} per km is unusually {'low' if v < lo else 'high'}",
             f"Civil cost {inr(t['amount'])} over {n / 1000:.3f} km is {inr(t['amount'] / n * 1000)} per km, or {rs(round(v))} per m² of the {w:g} m paved carriageway. The screening range is "
             f"{rs(lo)} to {rs(hi)} per m², set by PRAMAAN and not an NHAI norm.", [_ev(t["ev"], "Civil cost"), _ev(e["ev"], "Project length")], extracted=f"{rs(round(v))} per m²",
             expected=f"{rs(lo)} to {rs(hi)} per m²", action="Ask the consultant to explain what drives the cost, against NHAI's normative cost.", confidence=0.6)


@rule("CST-12", "Items without a price", "cost", "DATA-INTEGRITY", "Every item with a quantity has a rate and an amount.")
def cst12(ctx, r):
    hits = [(b, i) for b in bills(ctx) for i in b["items"] if i["qty"] > 0 and "rate only" not in i["desc"].lower() and not check(ctx, r, bool(i["rate"] or i["amount"]))]

    def one(b, i):
        emit(ctx, r, "Major", f"{b['sheet']}: {name(i)} has no price", f"{name(i)[0].upper() + name(i)[1:]} has a quantity of {i['qty']:,g} {i['unit']} but no rate and no amount, so it adds nothing to the estimate.",
             [ev(ctx, b, i, ("rate", "qty"))], extracted="No rate", expected="A rate", action="Price the item, or remove it.")

    def many(b, hs):
        emit(ctx, r, "Major", f"{b['sheet']}: {len(hs)} items have no price", f"{len(hs)} items of sheet '{b['sheet']}' have a quantity but no rate and no amount.",
             [ev(ctx, b, i, ("rate", "qty")) for _, i in hs[:8]], extracted=f"{len(hs)} items", expected="0 items", action="Price the items, or remove them.")
    by_sheet(hits, one, many)


@rule("CST-13", "Earthwork measurement sheets", "cost", "DATA-INTEGRITY",
      "Each cross section in a measurement sheet: area × length equals its volume. The measured volume is not more than the embankment billed in the BOQ.")
def cst13(ctx, r):
    mbs = ctx.get("cost_estimate", "measurements", default=[]) or []
    for mb in mbs:
        bad = []
        for it in mb["items"]:
            if it["area"] is None or it["length"] is None or it["volume"] is None:
                continue
            want = it["area"] * it["length"]
            if not check(ctx, r, abs(it["volume"] - want) <= max(1.0, 0.01 * want)):
                bad.append((it, want))
        if bad:
            it, want = bad[0]
            emit(ctx, r, "Major" if len(bad) > 2 else "Minor", f"'{mb['sheet']}': {len(bad)} section(s) where area × length is not the volume",
                 f"In '{mb['sheet']}', {len(bad)} cross section(s) state a volume that is not their area times their length. The first, at {it['ch']}, has "
                 f"{it['area']:g} m² × {it['length']:g} m = {want:,.1f} m³ but states {it['volume']:,.1f} m³.",
                 [_ev(x["ev"], f"Row {x['row']}") for x, _ in bad[:4]], extracted=f"{it['volume']:,.1f} cum", expected=f"{want:,.1f} cum",
                 action="Correct the measurement sheet and carry the corrected volume into the BOQ.", confidence=0.9)
        total = sum(it["volume"] for it in mb["items"] if it["volume"] is not None and "embank" in str(it["desc"] or "").lower())
        billed = [(b, i) for b in bills(ctx) for i in b["items"] if i["unit_std"] == "cum" and re.search(r"embankment", i["desc"] or "", re.I)]
        if total and billed:
            got = sum(i["qty"] for _, i in billed)
            if not check(ctx, r, total <= got * 1.01):
                emit(ctx, r, "Major", f"Measured embankment ({total:,.0f} cum) is more than the BOQ bills ({got:,.0f} cum)",
                     f"'{mb['sheet']}' measures {total:,.0f} m³ of embankment, but the BOQ bills only {got:,.0f} m³. A measurement sheet cannot hold more than the BOQ it supports.",
                     [ev(ctx, b, i, ("qty",)) for b, i in billed[:2]] + [_ev(mb["items"][0]["ev"], mb["sheet"])], extracted=f"{got:,.0f} cum", expected=f"at least {total:,.0f} cum",
                     action="Bring the BOQ quantity and the measurement sheet into agreement.", confidence=0.8)


def _sor_match(desc: str, unit: str, items: list[dict]):
    """the schedule item whose wording is closest to this BOQ item, in the same unit, if it is close enough"""
    best, score = None, 0
    for it in items:
        if it["unit"] != unit:
            continue
        sc = fuzz.token_set_ratio(desc.lower(), it["item"].lower())
        if sc > score:
            best, score = it, sc
    return (best, score) if score >= 85 else (None, score)


@rule("CST-14", "Rates against the schedule of rates", "cost", "NHAI-COST",
      "When the active rule pack carries the office's schedule of rates, each BOQ rate is compared with the matching item, within the pack's tolerance.")
def cst14(ctx, r):
    s = sor()
    if not s:
        return
    tol = s.get("tolerance", 0.15)
    for b in bills(ctx):
        for i in b["items"]:
            if not i["rate"] or not i["desc"]:
                continue
            m, score = _sor_match(i["desc"], i["unit_std"], s["items"])
            if not m:
                continue
            gap = i["rate"] / m["rate"] - 1
            if check(ctx, r, abs(gap) <= tol):
                continue
            ref = f"{s['source']}{', item ' + str(m['code']) if m.get('code') else ''}"
            emit(ctx, r, "Major" if abs(gap) > 2 * tol else "Minor", f"{b['sheet']}: {name(i)} is {abs(gap) * 100:.0f}% {'above' if gap > 0 else 'below'} the schedule of rates",
                 f"{name(i)[0].upper() + name(i)[1:]} is priced at {rs(i['rate'])} per {i['unit']}. {ref} gives {rs(m['rate'])} per {m['unit']} for '{m['item']}' "
                 f"(wording match {score:.0f}%). The pack allows {tol * 100:.0f}% either way.",
                 [ev(ctx, b, i, ("rate",))], extracted=f"{rs(i['rate'])} per {m['unit']}", expected=f"{rs(m['rate'])} ± {tol * 100:.0f}% ({s['source']})",
                 action="Ask for the rate analysis behind this rate, or correct it to the schedule.", confidence=0.85 if score >= 95 else 0.7)
