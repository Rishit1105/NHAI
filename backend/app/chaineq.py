"""Chainage equation: the existing road's km to the design chainage, built from the DPR's own statements.

Schedule A describes the site as it is, in existing chainage; Schedule B and the drawings use design chainage.
Where the alignment is realigned or bypassed, Schedule B gives both (existing from/to and design from/to), and the
two schedules give both ends of the project. Between those anchor points the existing road is widened in place, so
the equation is linear there. With it, a structure Schedule A lists at its existing chainage can be found again in
Schedule B, instead of being reported missing because the two numbers differ by a couple of kilometres.
"""
from __future__ import annotations

import bisect

NEAR = 150.0       # metres a structure may sit from its counterpart after conversion


def anchors(ex: dict) -> dict:
    a, b = ex.get("schedule_a") or {}, ex.get("schedule_b") or {}
    pts: list[dict] = []
    la, eb = a.get("length_km") or {}, b.get("extent") or {}
    if la.get("from") is not None and eb.get("from") is not None:
        pts.append({"ex": la["from"], "de": eb["from"], "what": "Project start", "ev": [la.get("ev"), eb.get("ev")]})
    segs = []
    for kind, rows in (("Realignment", b.get("realignments") or []), ("Bypass", b.get("bypasses") or [])):
        for r in rows:
            if None in (r.get("ex_from"), r.get("ex_to"), r.get("from"), r.get("to")):
                continue
            name = f"{kind}{' ' + r['name'] if r.get('name') else ''}"
            pts.append({"ex": r["ex_from"], "de": r["from"], "what": f"{name} starts", "ev": [r.get("ev")]})
            pts.append({"ex": r["ex_to"], "de": r["to"], "what": f"{name} ends", "ev": [r.get("ev")]})
            segs.append({"kind": kind.lower(), "name": name, "ex_from": r["ex_from"], "ex_to": r["ex_to"], "from": r["from"], "to": r["to"], "ev": r.get("ev")})
    if la.get("to") is not None and eb.get("to") is not None:
        pts.append({"ex": la["to"], "de": eb["to"], "what": "Project end", "ev": [la.get("ev"), eb.get("ev")]})
    pts.sort(key=lambda p: p["ex"])
    for p in pts:
        p["offset"] = round(p["de"] - p["ex"], 1)
        p["ev"] = [e for e in p["ev"] if e]
    # the stretches between anchors, with how much shorter or longer the design is there
    stretches = []
    for p, q in zip(pts, pts[1:]):
        seg = next((s for s in segs if s["ex_from"] == p["ex"] and s["ex_to"] == q["ex"]), None)
        el, dl = q["ex"] - p["ex"], q["de"] - p["de"]
        stretches.append({"ex_from": p["ex"], "ex_to": q["ex"], "from": p["de"], "to": q["de"], "existing_m": round(el), "design_m": round(dl),
                          "change_m": round(dl - el), "kind": seg["kind"] if seg else "widening", "name": seg["name"] if seg else "Existing road widened",
                          "odd": dl <= 0 or (not seg and el > 0 and abs(dl - el) / el > 0.1)})
    return {"anchors": pts, "stretches": stretches,
            "lengths": {"schedule_a": la.get("value"), "schedule_b": round((eb["to"] - eb["from"]) / 1000, 3) if eb.get("to") is not None else None}}


def to_design(ch: float, pts: list[dict]) -> float | None:
    if len(pts) < 2:
        return None
    xs = [p["ex"] for p in pts]
    i = max(1, min(len(pts) - 1, bisect.bisect_right(xs, ch)))
    p, q = pts[i - 1], pts[i]
    if q["ex"] == p["ex"]:
        return p["de"]
    return p["de"] + (ch - p["ex"]) * (q["de"] - p["de"]) / (q["ex"] - p["ex"])


A_LISTS = (("major_bridges", "Major bridge"), ("minor_bridges", "Minor bridge"), ("culverts", "Culvert"))
B_LISTS = ("new_major_bridges", "new_minor_bridges", "recon_bridges", "recon_culverts", "new_box_culverts", "new_pipe_culverts")


def reconcile(ex: dict, eq: dict) -> dict:
    """Schedule A's existing structures found again in Schedule B, by raw chainage and through the equation"""
    a, b = ex.get("schedule_a") or {}, ex.get("schedule_b") or {}
    cand = sorted((x["ch"], k, x.get("ev")) for k in B_LISTS for x in (b.get(k) or []) if x.get("ch") is not None)
    chs = [c[0] for c in cand]
    pts = eq["anchors"]
    realigned = [(s["ex_from"], s["ex_to"]) for s in eq["stretches"] if s["kind"] != "widening"]

    def near(ch):
        i = bisect.bisect_left(chs, ch)
        best = min((cand[j] for j in (i - 1, i) if 0 <= j < len(cand)), key=lambda c: abs(c[0] - ch), default=None)
        return best if best and abs(best[0] - ch) <= NEAR else None

    rows = []
    for key, label in A_LISTS:
        for x in a.get(key) or []:
            ch = x.get("ch")
            if ch is None:
                continue
            d = to_design(ch, pts)
            off = any(lo <= ch <= hi for lo, hi in realigned)
            raw, conv = near(ch), (near(d) if d is not None and not off else None)
            rows.append({"what": label, "existing": ch, "design": None if d is None else round(d), "on_realigned": off,
                         "raw_match": raw and {"ch": raw[0], "list": raw[1]}, "match": conv and {"ch": conv[0], "list": conv[1], "gap": round(conv[0] - d)}, "ev": x.get("ev"),
                         "match_ev": conv and conv[2]})
    live = [r for r in rows if not r["on_realigned"]]
    same = lambda r, m: bool(m) and (("bridge" in m["list"]) == (r["what"] != "Culvert"))   # a bridge found as a bridge, a culvert as a culvert
    for r in rows:
        r["raw_same"], r["same"] = same(r, r["raw_match"]), same(r, r["match"])
    return {"rows": rows, "near_m": NEAR, "count": len(rows), "on_realigned": len(rows) - len(live),
            "matched_raw": sum(1 for r in live if r["raw_match"]), "matched": sum(1 for r in live if r["match"]), "checked": len(live),
            "matched_raw_same": sum(1 for r in live if r["raw_same"]), "matched_same": sum(1 for r in live if r["same"])}


def build(ex: dict) -> dict:
    eq = anchors(ex)
    return {**eq, "reconcile": reconcile(ex, eq) if len(eq["anchors"]) >= 2 else None}
