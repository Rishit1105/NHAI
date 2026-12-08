"""Design-stage road safety screen.

Reads what the DPR already states (curve report, Schedules A and B) and lists the places a road safety auditor should look at
first, with the crash each could cause. It is a screen: it does not replace the independent audit team or a site visit.

Limits with a code behind them come from rules/codes.py. The rest are PRAMAAN's own screening values and say so ("own" below).
"""
from __future__ import annotations

import csv
import io
import math

from .ingest.chainage import fmt_ch
from .rules.codes import CODES

FRICTION = CODES["IRC73-R"]["values"]["f"]
SIGHT = CODES["SP84-T2.7"]["values"]
GRADE = CODES["SP84-T2.8"]["values"]
MEDIAN = CODES["SP84-T2.2"]["values"]["open_raised"]
HALF_LANE = CODES["SP84-2.4"]["values"]["lane"] / 2

LOOK_BACK = 500      # m before a curve in which a driver settles on a speed (own)
JUNCTION_NEAR = 300  # m within which an underpass or flyover serves a junction (own)
CROSS_TOWN, CROSS_OPEN = 2000, 5000  # m between crossings in a built-up and an open stretch (own)
SERVICE_SHARE = 0.5  # part of a built-up stretch that should have a service or slip road (own)
PENALTY = {"High": 2.0, "Medium": 1.0, "Low": 0.5}

CHECKS = {  # key: (name, crash it can cause, basis)
    "speed": ("Sudden drops in speed", "Running off the road", "Comfortable speed from IRC:73; a drop over 10 km/h is fair and over 20 km/h poor (Lamm's consistency criteria)"),
    "crest": ("Sight over crests", "Rear-end", "Stopping and intermediate sight distance, IRC:SP:84-2019 Table 2.7"),
    "valley": ("Headlight sight in dips", "Rear-end at night", "Stopping sight distance, IRC:SP:84-2019 Table 2.7"),
    "bend": ("Sight around bends", "Rear-end", "Stopping sight distance, IRC:SP:84-2019 Table 2.7. Assumes a barrier or planting along the middle of the median"),
    "hidden": ("Bends hidden by a crest", "Running off the road", "PRAMAAN screening value"),
    "grade": ("Steep slopes", "Rear-end", "IRC:SP:84-2019 Table 2.8"),
    "median": ("Narrow median", "Head-on", "IRC:SP:84-2019 Table 2.2"),
    "junction": ("Junctions at road level", "Side impact", "PRAMAAN screening value"),
    "crossing": ("Places to cross", "Pedestrian", "PRAMAAN screening value"),
    "service": ("Local traffic in towns", "Side impact and pedestrian", "PRAMAAN screening value"),
}


# ---------------------------------------------------------------- sight distance
def stopping(v: float, k_table: dict | None = None) -> float:
    """Stopping sight distance at v km/h: the code's table, else the K-values the DPR works to, else the formula behind both."""
    t = SIGHT.get(str(int(v)))
    if t:
        return float(t["ssd"])
    row = (k_table or {}).get(str(int(v))) or (k_table or {}).get(int(v)) or {}   # text keys once it has been through JSON
    k = row.get("ssd")
    return math.sqrt(440 * k) if k else 0.278 * v * 2.5 + v * v / (254 * 0.35)


def crest_sight(K: float, A: float, heights: float = 4.4) -> float:
    """How far a driver sees over a crest. K in m per %, A as a fraction. heights: 4.4 for stopping, 9.6 for intermediate sight."""
    L = K * A * 100
    s = math.sqrt(heights * L / A)
    return s if s <= L else (L + heights / A) / 2


def valley_sight(K: float, A: float) -> float:
    """How far headlights reach in a dip. Infinite where the dip is too slight to cut the beam."""
    L = K * A * 100
    # S ≤ L: L = A S² / (1.5 + 0.035 S)
    s = (0.035 * L + math.sqrt((0.035 * L) ** 2 + 6 * A * L)) / (2 * A)
    if s <= L:
        return s
    d = 2 - 0.035 / A
    return (L + 1.5 / A) / d if d > 0 else math.inf


def comfortable(radius: float, e_pct: float) -> float:
    return math.sqrt(127 * radius * (e_pct / 100 + FRICTION))


# ---------------------------------------------------------------- the screen
def _rows(d: dict, *keys):
    return [x for k in keys for x in (d.get(k) or [])]


def audit(ex: dict) -> dict | None:
    """None if the DPR gives neither a curve report nor the schedules."""
    cr, a, b = (ex.get(k) or {} for k in ("curve_report", "schedule_a", "schedule_b"))
    hcr = sorted((x for x in cr.get("hcr") or [] if x.get("start") is not None and x.get("end") is not None), key=lambda x: x["start"])
    vcr = sorted((x for x in cr.get("vcr") or [] if x.get("pvi") is not None), key=lambda x: x["pvi"])
    ext = b.get("extent") or {}
    lo = ext.get("from") if ext.get("from") is not None else (hcr[0]["start"] if hcr else None)
    hi = ext.get("to") if ext.get("to") is not None else (hcr[-1]["end"] if hcr else None)
    if lo is None or hi is None or hi <= lo or not (hcr or b):
        return None
    ds = (b.get("design_speed") or {}).get("value") or next((x["speed"] for x in hcr if x.get("speed")), None)
    kt = cr.get("k_table")
    issues: list[dict] = []
    counts = {k: None for k in CHECKS}   # None: the DPR does not give what the check needs

    def add(key, level, ch_from, ch_to, title, why, fix, evs=(), found=None, needed=None):
        issues.append({"check": key, "check_name": CHECKS[key][0], "crash": CHECKS[key][1], "basis": CHECKS[key][2], "level": level,
                       "ch_from": ch_from, "ch_to": ch_to if ch_to is not None else ch_from, "title": title, "why": why, "fix": fix,
                       "found": found, "needed": needed, "evidence": [e for e in evs if e]})

    # --- speed along the road
    profile, sharp = [], []
    curves = [x for x in hcr if x.get("radius") and x.get("e") is not None]
    if hcr and ds:
        counts["speed"] = len(curves)
        for x in hcr:
            v = ds
            if x.get("radius") and x.get("e") is not None:
                v = min(ds, comfortable(x["radius"], x["e"]))
            profile.append({"from": x["start"], "to": x["end"], "v": round(min(v, x.get("speed") or ds))})
        for x, p in zip(hcr, profile):
            if x not in curves:
                continue
            near = lambda s, t: [q["v"] for q in profile if q is not p and q["from"] < t and q["to"] > s]  # noqa: E731
            before, after = near(x["start"] - LOOK_BACK, x["start"]), near(x["end"], x["end"] + LOOK_BACK)
            came = max(before + after, default=p["v"])
            drop = came - p["v"]
            if drop > 10:
                sharp.append(x)
                add("speed", "High" if drop > 20 else "Medium", x["start"], x["end"], f"Drivers must slow from {came} to {p['v']} km/h at a bend",
                    f"The road beside this bend invites {came} km/h. The bend, {x['radius']:.0f} m in radius, suits only {p['v']} km/h, so a driver who does not expect it can leave the road.",
                    "Ease the bend. If it must stay, step the speed limit down before it and add curve signs, chevrons and a crash barrier on the outside.",
                    [x.get("ev")], found=f"{drop} km/h drop", needed="10 km/h or less")

    # --- sight
    blind = []   # crests where a driver cannot see the intermediate distance
    vertical = [x for x in vcr if x.get("K") and x.get("A") and x.get("curve") in ("Crest", "Sag")]
    if vcr and ds:
        counts["crest"] = sum(x["curve"] == "Crest" for x in vertical)
        counts["valley"] = sum(x["curve"] == "Sag" for x in vertical)
        for x in vertical:
            K, A, v = x["K"], abs(x["A"]), x.get("speed") or ds
            A = A / 100 if A > 0.2 else A   # some reports give per cent
            ssd, half = stopping(v, kt), max(50, K * A * 50)
            c0, c1 = max(lo, x["pvi"] - half), min(hi, x["pvi"] + half)
            if x["curve"] == "Crest":
                s, isd = crest_sight(K, A), crest_sight(K, A, 9.6)
                if isd < 2 * ssd * 0.99:
                    blind.append((c0, c1, x))
                if s < ssd * 0.99:
                    add("crest", "High", c0, c1, f"Crest hides the road beyond {s:.0f} m", f"At {v:.0f} km/h a driver needs {ssd:.0f} m to stop for something on the road, but this crest shows only {s:.0f} m of it.",
                        "Lengthen the vertical curve.", [x.get("ev")], f"{s:.0f} m", f"{ssd:.0f} m")
                elif isd < 2 * ssd * 0.99:
                    add("crest", "Low", c0, c1, f"Short view over a crest, {isd:.0f} m", f"There is room to stop, but other vehicles come into view {isd:.0f} m away where {2 * ssd:.0f} m is desirable at {v:.0f} km/h.",
                        "Lengthen the vertical curve, and keep junctions, openings and merges off this crest.", [x.get("ev")], f"{isd:.0f} m", f"{2 * ssd:.0f} m")
            else:
                s = valley_sight(K, A)
                if s < ssd * 0.99:
                    add("valley", "Medium", c0, c1, f"Headlights reach only {s:.0f} m in a dip", f"At night the dip cuts the headlight beam at {s:.0f} m, short of the {ssd:.0f} m needed to stop at {v:.0f} km/h.",
                        "Lengthen the vertical curve, or light this stretch.", [x.get("ev")], f"{s:.0f} m", f"{ssd:.0f} m")
        if curves:
            counts["hidden"] = len(curves)
            for x in sharp:
                hit = next((t for t in blind if t[0] < x["end"] and t[1] > x["start"] - 100), None)
                if hit:
                    add("hidden", "High", x["start"], x["end"], "A sharp bend is hidden behind a crest", "Drivers meet a bend they must slow for before they can see it.",
                        "Move the crest clear of the bend, or ease one of them.", [x.get("ev"), hit[2].get("ev")])
    med = b.get("median_width") or {}
    if curves and ds and med.get("value"):
        counts["bend"] = len(curves)
        have = HALF_LANE + med["value"] / 2
        for x in curves:
            v = x.get("speed") or ds
            ssd = stopping(v, kt)
            need = x["radius"] * (1 - math.cos(min(math.pi / 2, ssd / (2 * x["radius"]))))
            if need > have * 1.02:
                see = 2 * x["radius"] * math.acos(max(-1, 1 - have / x["radius"]))
                add("bend", "Medium" if need > 1.5 * have else "Low", x["start"], x["end"], f"The median can block the view on a {x['radius']:.0f} m bend",
                    f"In the lane beside the median, a barrier or planting along the middle of the median leaves about {see:.0f} m of view. Stopping from {v:.0f} km/h takes {ssd:.0f} m.",
                    f"Keep the median clear of anything above driver eye level here, or set it back {need:.1f} m from the middle of that lane.", [x.get("ev"), med.get("ev")], f"{see:.0f} m", f"{ssd:.0f} m")

    # --- slope, median
    if vcr and "plain" in (cr.get("terrain") or "plain").lower():
        counts["grade"] = len(vcr) - 1
        for p, q in zip(vcr, vcr[1:]):
            g = p.get("g_out")
            if g is None or abs(g) * 100 <= GRADE["plain_ruling"] + 0.005:
                continue
            over = abs(g) * 100 > GRADE["plain_limiting"] + 0.005
            add("grade", "Medium" if over else "Low", p["pvi"], q["pvi"], f"{abs(g) * 100:.1f}% slope for {q['pvi'] - p['pvi']:.0f} m",
                "Loaded trucks slow to a crawl uphill and can overheat their brakes downhill, while cars come up behind at full speed.",
                "Flatten the slope, or add a climbing lane and downhill warning signs.", [p.get("ev")], f"{abs(g) * 100:.1f}%", f"{GRADE['plain_ruling']}%")
    if med.get("value") is not None:
        counts["median"] = 1
        if med["value"] < MEDIAN - 0.01:
            add("median", "Medium", None, None, f"Median is {med['value']:g} m wide, narrower than {MEDIAN:g} m", "A narrow median gives an out-of-control vehicle less room before it reaches oncoming traffic. It applies to the whole road.",
                "Provide a crash barrier along the full median, or restore the width.", [med.get("ev")], f"{med['value']:g} m", f"{MEDIAN:g} m")

    # --- people and local traffic
    cross = sorted({x["ch"]: x for x in _rows(b, "vup", "lvup", "svup", "pup", "flyovers") if x.get("ch") is not None}.values(), key=lambda x: x["ch"])
    through = [x["ch"] for x in _rows(b, "vup", "lvup", "svup", "flyovers") if x.get("ch") is not None]
    junctions = [j for j in a.get("junctions") or [] if j.get("ch") is not None and lo <= j["ch"] <= hi]
    if junctions and through:
        counts["junction"] = len(junctions)
        for j in junctions:
            d = min(abs(j["ch"] - t) for t in through)
            if d > JUNCTION_NEAR:
                add("junction", "High", j["ch"], None, f"Side road meets the highway with no underpass near, {fmt_ch(j['ch'])}", f"Schedule A lists a junction here. The nearest underpass or flyover for vehicles is {d:.0f} m away, so local traffic may cross or turn through fast traffic.",
                    "Confirm the chainage, then provide an underpass or close the access and lead it to the nearest one by service road.", [j.get("ev")], f"{d:.0f} m away", f"within {JUNCTION_NEAR} m")
    land = [x for x in a.get("land_use") or [] if x.get("from") is not None and x.get("to") is not None and x["to"] > x["from"]]
    towns = [x for x in land if "built" in (x.get("text") or "").lower()]
    if land and cross:
        counts["crossing"] = len(cross) + 1
        at = [lo] + [x["ch"] for x in cross] + [hi]
        for p, q in zip(at, at[1:]):
            town = next((t for t in towns if min(q, t["to"]) - max(p, t["from"]) > CROSS_TOWN), None)
            if not town and q - p <= CROSS_OPEN:
                continue
            p1, q1 = (max(p, town["from"]), min(q, town["to"])) if town else (p, q)
            add("crossing", "Medium" if town else "Low", p1, q1, f"{(q1 - p1) / 1000:.1f} km {'of town ' if town else ''}with nowhere to cross", f"There is no underpass or flyover between {fmt_ch(p)} and {fmt_ch(q)}. People will cross the carriageway on foot.",
                "Add a pedestrian underpass or foot overbridge, and fence the median.", [town.get("ev")] if town else [], f"{(q1 - p1) / 1000:.1f} km", f"{(CROSS_TOWN if town else CROSS_OPEN) / 1000:g} km")
    if towns:
        counts["service"] = len(towns)
        side = _rows(b, "service_roads", "slip_roads")
        for t in towns:
            got = _covered(t["from"], t["to"], [(x["from"], x["to"]) for x in side if x.get("from") is not None and x.get("to") is not None])
            part = got / (t["to"] - t["from"])
            if part < SERVICE_SHARE:
                add("service", "Medium", t["from"], t["to"], f"Built-up stretch with a service road along only {part * 100:.0f}% of it", "Where there is no service road, tractors, two-wheelers and people on foot share the main carriageway with fast traffic.",
                    "Extend the service roads through the built-up stretch, or fence it and close direct access.", [t.get("ev")], f"{part * 100:.0f}%", f"{SERVICE_SHARE * 100:.0f}%")

    order = {"High": 0, "Medium": 1, "Low": 2}
    issues.sort(key=lambda i: (order[i["level"]], i["ch_from"] if i["ch_from"] is not None else -1))
    for n, i in enumerate(issues, 1):
        i["no"] = n
    return {"from": lo, "to": hi, "design_speed": ds, "issues": issues, "profile": profile, "km": _rate(lo, hi, issues),
            "checks": [{"key": k, "name": v[0], "crash": v[1], "basis": v[2], "checked": counts[k], "issues": sum(i["check"] == k for i in issues)} for k, v in CHECKS.items()]}


def _covered(lo: float, hi: float, spans: list[tuple[float, float]]) -> float:
    total, end = 0.0, lo
    for s, t in sorted(spans):
        s, t = max(s, end), min(t, hi)
        if t > s:
            total, end = total + t - s, t
    return total


def _rate(lo, hi, issues) -> list[dict]:
    """Each kilometre from 5 (nothing found) down to 1. The worst issue of each kind counts once; 2 off for high, 1 for medium, half for low."""
    out, k = [], lo
    while k < hi - 1:
        e = min(hi, k + 1000)
        worst: dict[str, float] = {}
        nos = []
        for i in issues:
            if i["ch_from"] is None:
                continue
            if i["ch_from"] < e and i["ch_to"] > k or k <= i["ch_from"] < e:
                worst[i["check"]] = max(worst.get(i["check"], 0), PENALTY[i["level"]])
                nos.append(i["no"])
        out.append({"from": k, "to": e, "score": max(1.0, 5 - sum(worst.values())), "issues": nos})
        k = e
    return out


def to_csv(d: dict) -> str:
    """The issue sheet, with blank columns for the designer and the auditor."""
    f = io.StringIO()
    w = csv.writer(f)
    w.writerow(["No.", "Priority", "From", "To", "Safety issue", "Why it matters", "Likely crash", "Found", "Needed", "Suggested measure", "Basis", "Source", "Designer's response", "Auditor's decision"])
    for i in d["issues"]:
        src = "; ".join(f"{e.get('file', '')} {(e.get('sheet') + ' ' + (e.get('cell') or '')) if e.get('sheet') else 'p.' + str(e.get('page'))}" for e in i["evidence"])
        row = [i["no"], i["level"], fmt_ch(i["ch_from"]) if i["ch_from"] is not None else "Whole road", fmt_ch(i["ch_to"]) if i["ch_to"] is not None else "",
               i["title"], i["why"], i["crash"], i["found"] or "", i["needed"] or "", i["fix"], i["basis"], src, "", ""]
        # a spreadsheet would run text that starts like a formula
        w.writerow(["'" + c if isinstance(c, str) and c.startswith(("=", "+", "-", "@")) else c for c in row])
    return "﻿" + f.getvalue()
