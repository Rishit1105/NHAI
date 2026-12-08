"""How much land the road needs beyond what Schedule A says is already there.

Needed width at each 100 m = paved width + median + earthen shoulders + service or slip roads + side slopes + a margin for the
drain. The widths come from the DPR, the height of the bank from the road and ground levels. Shoulder, slope and margin are
assumptions, shown to the officer. It is a screen: the joint measurement survey decides the real boundary.
"""
from __future__ import annotations

import csv
import io

from .ingest.chainage import fmt_ch

STEP = 100.0
SHOULDER = 2.0       # m of earthen shoulder on each side (assumed)
GAP = 2.0            # m between the main road and a service or slip road (assumed)
PLAIN_H = 1.5        # m of bank where no ground level is known (assumed)
WIDEST = 15.0        # m; a wider service road is taken as a slip of the pen and read as 7 m
MAX_H = 12.0         # m; a higher bank would be a wall or a viaduct
CLASSES = ("Built-up", "Agricultural", "Barren or open", "Forest", "Other")


def land_class(text: str) -> str:
    t = (text or "").lower()
    for key, name in (("forest", "Forest"), ("built", "Built-up"), ("urban", "Built-up"), ("agri", "Agricultural"), ("cultiv", "Agricultural"), ("barren", "Barren or open"), ("open", "Barren or open")):
        if key in t:
            return name
    return "Other"


def _at(rows: list[dict], ch: float) -> dict | None:
    return next((x for x in rows if x["from"] <= ch < x["to"]), None)


def _spans(rows) -> list[dict]:
    return sorted((x for x in rows or [] if x.get("from") is not None and x.get("to") is not None and x["to"] > x["from"]), key=lambda x: x["from"])


def _level(points: list[dict], ch: float) -> float | None:
    """height of the road above the ground, either way"""
    if not points or not points[0]["ch"] - 1 <= ch <= points[-1]["ch"] + 1:
        return None
    lo, hi = 0, len(points) - 1
    while hi - lo > 1:
        mid = (lo + hi) // 2
        lo, hi = (mid, hi) if points[mid]["ch"] <= ch else (lo, mid)
    a, b = points[lo], points[hi]
    if None in (a.get("frl"), b.get("frl"), a.get("ground"), b.get("ground")):
        return None
    t = (ch - a["ch"]) / max(1e-9, b["ch"] - a["ch"])
    h = lambda p: p["frl"] - p["ground"]      # noqa: E731
    return abs(h(a) + (h(b) - h(a)) * t)


def estimate(ex: dict, points: list[dict], slope: float = 2.0, margin: float = 3.0) -> dict | None:
    """None if the DPR does not give the right of way and the paved width."""
    a, b = ex.get("schedule_a") or {}, ex.get("schedule_b") or {}
    have = [x for x in _spans(a.get("row")) if x.get("values")]
    paved = (b.get("paved_width_open") or {}).get("value")
    if not have or not paved:
        return None
    town_w = (b.get("paved_width_builtup") or {}).get("value") or paved
    median = (b.get("median_width") or {}).get("value") or 0.0
    use, tcs = _spans(a.get("land_use")), _spans(b.get("tcs") or (ex.get("tcs_schedule") or {}).get("tcs"))
    side = _spans([*(b.get("service_roads") or []), *(b.get("slip_roads") or [])])
    odd = [x for x in side if (x.get("width") or 0) > WIDEST]
    side = [{**x, "width": 7.0} if x in odd else x for x in side]
    lo, hi = have[0]["from"], have[-1]["to"]
    bins, guessed, ch = [], 0, lo
    while ch < hi - 1:
        end = min(hi, ch + STEP)
        mid = (ch + end) / 2
        row = _at(have, mid)
        if row:
            t, u = _at(tcs, mid) or {}, _at(use, mid) or {}
            name, desc = t.get("tcs") or "", (t.get("desc") or "").lower()
            walled = name.startswith(("TCS-8", "TCS-9", "TCS-12", "TCS-13")) or any(k in desc for k in ("rs wall", "bridge", "flyover"))
            h = _level(points, mid)
            if h is None:
                guessed += 1
                h = PLAIN_H
            h = min(h, MAX_H)
            town = name.startswith("TCS-7") or "built-up" in desc
            w = {"road": (town_w if town else paved) + median + 2 * SHOULDER, "side": 0.0, "bank": 0.0 if walled else 2 * slope * h, "margin": 2 * margin}
            for k in ("lhs", "rhs"):        # a service and a slip road listed for one side are one road
                w["side"] += max(((x.get("width") or 7.0) + GAP for x in side if x["from"] <= mid < x["to"] and x.get(k)), default=0.0)
            need = sum(w.values())
            got = float(row["values"][0])
            bins.append({"from": ch, "to": end, "need": round(need, 1), "have": got, "extra": round(max(0.0, need - got), 1), "use": land_class(u.get("text")), **{k: round(v, 1) for k, v in w.items()}})
        ch = end
    ha = lambda rows, key: sum((x["to"] - x["from"]) * x[key] for x in rows) / 1e4     # noqa: E731
    stretches = []
    for r in have:
        mine = [x for x in bins if r["from"] <= (x["from"] + x["to"]) / 2 < r["to"]]
        u = _at(use, (r["from"] + r["to"]) / 2) or {}
        if mine:
            stretches.append({"from": r["from"], "to": r["to"], "have": float(r["values"][0]), "widest": max(x["need"] for x in mine), "extra_ha": round(ha(mine, "extra"), 2),
                              "short_m": round(sum(x["to"] - x["from"] for x in mine if x["extra"] > 0)), "use": land_class(u.get("text")), "evidence": [e for e in (r.get("ev"), u.get("ev")) if e]})
    total = ha(bins, "extra")
    by = [{"use": c, "ha": round(ha([x for x in bins if x["use"] == c], "extra"), 2)} for c in CLASSES]
    need_ha = ha(bins, "need")
    return {"from": lo, "to": hi, "bins": bins, "stretches": stretches, "extra_ha": round(total, 2), "have_ha": round(ha(bins, "have"), 2), "need_ha": round(need_ha, 2),
            "by_use": [x for x in by if x["ha"] > 0], "short_km": round(sum(x["to"] - x["from"] for x in bins if x["extra"] > 0) / 1000, 2),
            "provision": _provision(ex, total), "clearing": _clearing(ex, need_ha),
            "odd": [{"from": x["from"], "to": x["to"], "width": x["width"], "evidence": x.get("ev")} for x in odd],
            "assumed": {"slope": slope, "margin": margin, "shoulder": SHOULDER, "gap": GAP, "no_ground": round(guessed / max(1, len(bins)), 3), "plain_h": PLAIN_H}}


def _provision(ex: dict, total: float) -> dict | None:
    """the sum the DPR sets aside for land, and what that comes to per hectare of this estimate"""
    for doc in ("dpr_main", "cost_estimate"):
        d = ex.get(doc) or {}
        for x in (d.get("cost_totals") or d.get("totals") or {}).values():
            if isinstance(x, dict) and "land acq" in (x.get("label") or "").lower() and x.get("amount"):
                return {"amount": x["amount"], "per_ha": round(x["amount"] / total) if total > 0.05 else None, "evidence": x.get("ev")}
    return None


def _clearing(ex: dict, need_ha: float) -> dict | None:
    """the area the BOQ pays to clear should cover the ground the road stands on"""
    d = ex.get("cost_estimate") or {}
    for b in d.get("boq") or []:
        for it in b["items"]:
            if "clearing and grubbing" in (it.get("desc") or "").lower() and it.get("qty") and (it.get("unit_std") or it.get("unit")) in ("sqm", "m2"):
                got = it["qty"] / 1e4
                return {"ha": round(got, 1), "short": got < 0.95 * need_ha,
                        "evidence": {"doc": "cost_estimate", "doc_title": d["file"].rsplit(".", 1)[0], "file": d["file"], "sheet": b["sheet"], "cell": f"D{it['row']}", "table": "Bill of quantities", "row_text": it["desc"]}}
    return None


def to_csv(d: dict) -> str:
    f = io.StringIO()
    w = csv.writer(f)
    w.writerow(["PRAMAAN estimate, not a survey", f"side slope {d['assumed']['slope']:g}:1", f"margin {d['assumed']['margin']:g} m", f"earthen shoulder {d['assumed']['shoulder']:g} m"])
    w.writerow(["From", "To", "Land use", "Existing width (m)", "Widest needed (m)", "Length short of land (m)", "Extra land (ha)"])
    for s in d["stretches"]:
        w.writerow([fmt_ch(s["from"]), fmt_ch(s["to"]), s["use"], s["have"], s["widest"], s["short_m"], s["extra_ha"]])
    w.writerow(["Total", "", "", "", "", sum(s["short_m"] for s in d["stretches"]), d["extra_ha"]])
    return "﻿" + f.getvalue()
