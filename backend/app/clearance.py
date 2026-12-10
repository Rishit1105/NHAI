"""Clearance register: the stretches and crossings of a DPR that need another authority's consent before work starts.

What triggers each clearance comes from the DPR's own schedules: forest and sanctuary stretches in Schedule A's
land table, canal syphons among its culverts, railway over-bridges in its structure totals, a realignment the main
report says is for a wildlife sanctuary. For each kind PRAMAAN then looks for what the DPR does about it: a cost
provision, and a chapter of the main report. A trigger with neither is flagged for the officer; PRAMAAN does not
judge whether the clearance will be granted.
"""
from __future__ import annotations

import re
from pathlib import Path

from . import tor

KINDS = [
    # key, label, consenting authority (general; the route varies by state and project), chapter pattern
    ("forest", "Forest land", "Forest department and MoEFCC, applied for through PARIVESH", r"forest"),
    ("wildlife", "Wildlife sanctuary or protected area", "National Board for Wildlife, through PARIVESH", r"wildlife|sanctuar|national\s+park|eco[\s-]*sensitive"),
    ("railway", "Railway crossing", "Railways: approval of the crossing's GAD", r"railway|\bROB\b|\bRUB\b|road\s+over\s+bridge"),
    ("irrigation", "Canal or irrigation crossing", "State irrigation or water resources department", r"irrigation|canal"),
]
PAT = {
    "forest": r"\bforest\b|reserve[ds]?\s+forest|protected\s+forest",
    "wildlife": r"sanctuar|national\s+park|wildlife|eco[\s-]*sensitive|tiger\s+reserve",
    "railway": r"railway|\brly\b|\bROB\b|\bRUB\b|level\s+crossing",
    "irrigation": r"canal|syphon|irrigation|distributary",
}


def _num(v):
    return v.get("value") if isinstance(v, dict) else v


def register(ex: dict, documents: list[dict], structures: list[dict] | None = None) -> dict:
    a = ex.get("schedule_a") or {}
    main = (ex.get("dpr_main") or {})
    items: dict[str, list[dict]] = {k: [] for k, *_ in KINDS}

    for r in a.get("land_use") or []:
        text = r.get("text") or ""
        for k in ("wildlife", "forest", "railway", "irrigation"):
            if re.search(PAT[k], text, re.I):
                items[k].append({"from": r.get("from"), "to": r.get("to"), "length": r.get("length"), "what": f"Land use: {re.sub(r'^[\d+.\s]+', '', text).strip() or text}", "ev": r.get("ev")})
                break
    for c in a.get("culverts") or []:
        row = ((c.get("ev") or {}).get("row_text") or "")
        if c.get("syphon") or re.search(PAT["irrigation"], row, re.I):
            items["irrigation"].append({"from": c.get("ch"), "to": c.get("ch"), "what": f"{c.get('kind', '')} culvert as canal syphon".strip(), "ev": c.get("ev")})
    for s in structures or []:
        if s.get("kind") in ("rob", "rub"):
            items["railway"].append({"from": s.get("ch"), "to": s.get("ch"), "what": s.get("label") or s["kind"].upper(), "ev": (s.get("source") or {}).get("ev") if isinstance(s.get("source"), dict) else None})
    real = (main.get("key_features") or {}).get("realignment") or {}
    if re.search(PAT["wildlife"], real.get("raw") or "", re.I):
        items["wildlife"].append({"from": None, "to": None, "what": f"Realignment: {real['raw']}", "ev": real.get("ev")})

    totals = a.get("structure_totals") or {}
    stated = {"railway": _num(totals.get("rob")), "irrigation": _num(totals.get("canal_syphon"))}

    main_doc = next((d for d in documents if d.get("role") == "dpr_main" and d.get("path")), None)
    main_path = Path(main_doc["path"]) if main_doc else None
    cost = main.get("cost_totals") or {}
    ce_tot = (ex.get("cost_estimate") or {}).get("totals") or {}

    rows = []
    for key, label, authority, chap in KINDS:
        provision = None
        for x in list(cost.values()) + list(ce_tot.values()):
            lab = (x.get("label") or "").lower() if isinstance(x, dict) else ""
            if x and isinstance(x, dict) and x.get("amount") and re.search(chap, lab, re.I) and re.search(r"clear|afforest|approval|shifting", lab):
                provision = {"label": x["label"], "amount": x["amount"], "ev": x.get("ev")}
                break
        hit = tor._find(main_path, rf"({chap}).*(clearance|approval|permission|NOC)|(clearance|approval|NOC).*({chap})") if main_path else None
        chapter = hit and {"page": hit["page"], "text": hit["text"], "heading": hit["heading"], "file": main_doc["file"]}
        its = sorted(items[key], key=lambda i: (i["from"] is None, i["from"] or 0))
        length = sum((i.get("to") or 0) - (i.get("from") or 0) for i in its if i.get("from") is not None and i.get("to") is not None)
        need = bool(its) or bool(stated.get(key))
        status = ("addressed" if (provision or chapter) else "unaddressed") if need else ("provision_only" if provision else "none")
        note = None
        if key in stated and stated[key] is not None and its and key != "railway":
            got = sum(1 for i in its if "syphon" in i["what"].lower())
            if got != stated[key]:
                note = f"Schedule A's totals give {int(stated[key])}, its table lists {got}"
        rows.append({"key": key, "label": label, "authority": authority, "items": its, "length_m": round(length), "stated": stated.get(key),
                     "provision": provision, "chapter": chapter, "status": status, "note": note})
    spans = [(r.get("from"), r.get("to")) for r in a.get("land_use") or [] if r.get("from") is not None and r.get("to") is not None]
    extent = {"from": min(f for f, _ in spans), "to": max(t for _, t in spans)} if spans else None
    return {"rows": rows, "extent": extent, "need": sum(1 for r in rows if r["status"] in ("addressed", "unaddressed")),
            "unaddressed": sum(1 for r in rows if r["status"] == "unaddressed")}
