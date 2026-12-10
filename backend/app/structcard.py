"""Structure card: one structure as every document of the DPR describes it.

A bridge appears in Schedule A (as it stands, in existing chainage), in Schedule B (what is to be built), on its GAD
sheet, under a typical cross-section, and in the findings. The card puts these side by side, field by field, and marks
where the documents disagree. Schedule A is reached through the chainage equation (chaineq.py).
"""
from __future__ import annotations

import re

from . import chaineq

NEAR = 60.0          # metres between two documents' chainage for the same structure
B_LISTS = {
    "new_major_bridges": "New major bridge", "new_minor_bridges": "New minor bridge", "recon_bridges": "Bridge to reconstruct",
    "recon_culverts": "Culvert to reconstruct", "new_box_culverts": "New box culvert", "new_pipe_culverts": "New pipe culvert",
    "vup": "Vehicular underpass", "lvup": "Light vehicle underpass", "pup": "Pedestrian / cattle underpass", "flyovers": "Flyover",
}
FAMILY = {"major_bridge": "bridge", "minor_bridge": "bridge", "box_culvert": "culvert", "pipe_culvert": "culvert", "vup": "underpass",
          "lvup": "underpass", "pup": "underpass", "flyover": "flyover", "rob": "bridge", "rub": "underpass"}


def _fam_of_list(k: str) -> str:
    return "bridge" if "bridge" in k else "culvert" if "culvert" in k else "flyover" if k == "flyovers" else "underpass"


def _spans_text(sp) -> str | None:
    if not sp:
        return None
    return " + ".join(f"{int(n)} × {l:g}" for n, l in sp)


def _total(sp) -> float | None:
    return round(sum(n * l for n, l in sp), 2) if sp else None


def card(ex: dict, structures: list[dict], observations: list[dict], sid: str) -> dict | None:
    s = next((x for x in structures if x["id"] == sid), None)
    if not s:
        return None
    ch, fam = s["ch"], FAMILY.get(s["kind"], s["kind"])
    b, a = ex.get("schedule_b") or {}, ex.get("schedule_a") or {}
    sources: list[dict] = []

    for k, label in B_LISTS.items():
        if _fam_of_list(k) != fam:
            continue
        for r in b.get(k) or []:
            if r.get("ch") is not None and abs(r["ch"] - ch) <= NEAR:
                sources.append({"doc": "Schedule B", "what": label, "ch": r["ch"], "ev": r.get("ev"), "values": {
                    "spans": _spans_text(r.get("spans")), "length": r.get("total_length") or r.get("stated_length") or r.get("span_sum") or _total(r.get("spans")),
                    "vertical": r.get("vertical_clearance"), "horizontal": r.get("clear_span"), "width": r.get("roadway_width"), "skew": r.get("skew")}})

    eq = chaineq.anchors(ex)
    if len(eq["anchors"]) >= 2:
        for key, label in (("major_bridges", "Existing major bridge"), ("minor_bridges", "Existing minor bridge"), ("culverts", "Existing culvert")):
            if (key == "culverts") != (fam == "culvert"):
                continue
            for r in a.get(key) or []:
                d = chaineq.to_design(r["ch"], eq["anchors"]) if r.get("ch") is not None else None
                if d is not None and abs(d - ch) <= 150:
                    sources.append({"doc": "Schedule A", "what": label, "ch": r["ch"], "design_ch": round(d), "ev": r.get("ev"), "values": {
                        "spans": _spans_text(r.get("spans")) or (f"{int(r['nos'])} × {r['span']:g}" if r.get("nos") and r.get("span") else None),
                        "length": r.get("total_span") or _total(r.get("spans"))}})

    gad = []
    for g in (ex.get("gad_drawings") or {}).get("sheets") or []:
        if g.get("kind") == "index" or g.get("ch") is None or abs(g["ch"] - ch) > NEAR:
            continue
        f = {k: v.get("value") for k, v in (g.get("fields") or {}).items()}
        gad.append({"page": g.get("page"), "drawing_no": f.get("drawing_no"), "revision": f.get("revision"), "date": f.get("date"), "foundation": f.get("foundation"),
                    "deck_level": f.get("deck_level"), "ev": g.get("ev")})
        sources.append({"doc": "GAD", "what": f.get("title") or "General arrangement drawing", "ch": g["ch"], "ev": (g.get("fields") or {}).get("drawing_no", {}).get("ev") or g.get("ev"),
                        "values": {"spans": _spans_text(f.get("spans")), "length": f.get("overall"), "width": f.get("deck_width"), "skew": f.get("skew"),
                                   "vertical": f.get("clearance") if isinstance(f.get("clearance"), (int, float)) else None}})

    # field by field: does every document that states it agree?
    fields = []
    for key, label, tol in (("spans", "Spans (no. × m)", None), ("length", "Total length (m)", 0.5), ("vertical", "Vertical clearance (m)", 0.05),
                            ("horizontal", "Clear span (m)", 0.05), ("width", "Width (m)", 0.1), ("skew", "Skew (°)", 0.5)):
        vals = [(src["doc"], src["values"].get(key)) for src in sources if src["values"].get(key) not in (None, "")]
        if not vals:
            continue
        design = [v for d, v in vals if d != "Schedule A"]          # Schedule A is the old structure: a difference is expected
        if key == "spans":
            agree = len({str(v).replace(" ", "") for v in design}) <= 1
        else:
            nums = [float(v) for v in design]
            agree = not nums or max(nums) - min(nums) <= (tol or 0)
        fields.append({"key": key, "label": label, "values": [{"doc": d, "value": v} for d, v in vals], "agree": agree})

    tcs = next(({"tcs": t.get("tcs"), "desc": t.get("desc"), "from": t.get("from"), "to": t.get("to"), "ev": t.get("ev")}
                for t in b.get("tcs") or [] if t.get("from") is not None and t["from"] <= ch <= t["to"]), None)
    land = None
    if len(eq["anchors"]) >= 2:
        inv = [{"ex": p["de"], "de": p["ex"]} for p in eq["anchors"]]
        exch = chaineq.to_design(ch, sorted(inv, key=lambda p: p["ex"]))
        land = next(({"text": re.sub(r"^[\d+.\s]+", "", r.get("text") or "").strip() or r.get("text"), "ev": r.get("ev"), "existing_ch": round(exch)} for r in a.get("land_use") or []
                     if exch is not None and r.get("from") is not None and r["from"] <= exch <= r["to"]), None)
    reach = max(100.0, (s.get("length") or 0) / 2 + 50)
    sev = {"Critical": 0, "Major": 1, "Minor": 2, "Advisory": 3}
    finds, around = [], []
    for o in observations:
        lo = o.get("ch_from")
        if lo is None:
            continue
        hi = o.get("ch_to") or lo
        if not (lo - reach <= ch <= hi + reach) or hi - lo > 2000:
            continue
        row = {"id": o["id"], "rule": o["rule_id"], "severity": o["severity"], "title": o["title"], "status": o.get("status"), "from": lo, "to": hi}
        (finds if hi - lo <= 2 * reach else around).append(row)       # a point finding is about the structure; a stretch only passes it
    finds.sort(key=lambda o: sev.get(o["severity"], 9))
    around.sort(key=lambda o: sev.get(o["severity"], 9))

    i = structures.index(s)
    return {"structure": s, "sources": sources, "fields": fields, "gad": gad, "tcs": tcs, "land": land, "findings": finds, "around": around,
            "disagree": sum(1 for f in fields if not f["agree"]), "docs": sorted({x["doc"] for x in sources}),
            "prev": structures[i - 1]["id"] if i > 0 else None, "next": structures[i + 1]["id"] if i + 1 < len(structures) else None}


def index(ex: dict, structures: list[dict], observations: list[dict]) -> list[dict]:
    """every structure with how many documents describe it and how many fields disagree, for the list"""
    out = []
    for s in structures:
        c = card(ex, structures, observations, s["id"])
        out.append({"id": s["id"], "kind": s["kind"], "label": s.get("label"), "ch": s["ch"], "length": s.get("length"),
                    "docs": c["docs"], "disagree": c["disagree"], "findings": len(c["findings"]),
                    "worst": c["findings"][0]["severity"] if c["findings"] else None})
    return out
