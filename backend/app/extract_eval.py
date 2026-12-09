"""Field extraction accuracy: what PRAMAAN read from each synthetic DPR, against what the generator wrote into it.

The generator (dprgen.Design) holds every value it printed, seeded defects included, so each field has a known true value
without a person typing one in. This measures the reader, not the rules. It is only as wide as the fields listed here, and
synthetic PDFs are clean text: scans and real consultants' layouts will do worse.
"""
from __future__ import annotations

import math


def _g(ex, *path):
    for p in path:
        if not isinstance(ex, dict):
            return None
        ex = ex.get(p)
    return ex


def _v(x):
    return x.get("value") if isinstance(x, dict) else x


def fields(d, ex) -> list[tuple[str, str, object, object]]:
    """(document, field, true value, extracted value)"""
    sb, dm, ce = ex.get("schedule_b") or {}, ex.get("dpr_main") or {}, ex.get("cost_estimate") or {}
    n = lambda k: len(sb.get(k) or []) if sb.get(k) is not None else None      # noqa: E731
    out = [("Schedule B", "Project end chainage (m)", float(d.ch1), _g(sb, "extent", "to")),
           ("Schedule B", "Design speed (km/h)", float(d.V), _v(sb.get("design_speed"))),
           ("Schedule B", "Typical cross-section rows", len(d.tcs), n("tcs")),
           ("Schedule B", "VUPs", len(d.vup), n("vup")), ("Schedule B", "LVUPs", len(d.lvup), n("lvup")), ("Schedule B", "PUPs", len(d.pup), n("pup")),
           ("Schedule B", "Flyovers", len(d.flyovers), n("flyovers")), ("Schedule B", "New major bridges", len(d.major), n("new_major_bridges")),
           ("Schedule B", "New pipe culverts", len(d.pipe), n("new_pipe_culverts")), ("Schedule B", "New box culverts", len(d.new_box), n("new_box_culverts"))]
    for layer, v in d.sch_min.items():
        out.append(("Schedule B", f"Minimum {layer} (mm)", float(v), _v(_g(sb, "pavement_min", "flexible", layer))))
    for layer, (mcw, sr) in d.flex.items():
        out.append(("DPR main report", f"{layer} on the main carriageway (mm)", float(mcw), _g(dm, "pavement_flexible", layer, "mcw")))
    for layer, (mcw, _) in d.rigid.items():
        out.append(("DPR main report", f"Rigid {layer} (mm)", float(mcw), _g(dm, "pavement_rigid", layer, "mcw")))
    out += [("DPR main report", "Design traffic (msa)", float(d.msa_design), _v(dm.get("msa_design"))),
            ("DPR main report", "Design CBR (%)", float(d.cbr_design), _v(dm.get("cbr_design"))),
            ("Cost workbook", "Total civil cost (₹)", float(d.T_wb["civil"]), _g(ce, "totals", "civil", "amount")),
            ("Cost workbook", "BOQ items", sum(len(b["items"]) for b in d.boq["bills"]), sum(len(b.get("items") or []) for b in ce.get("boq") or []) if ce.get("boq") is not None else None)]
    return out


def _same(a, b) -> bool:
    if b is None:
        return False
    try:
        return math.isclose(float(a), float(b), rel_tol=1e-6, abs_tol=1e-6)
    except (TypeError, ValueError):
        return False


def evaluate(cids: list[str]) -> dict:
    from . import dprgen
    from .twin.model import _review_cache
    rows = []
    for cid in cids:
        d, ex = dprgen.Design(cid), _review_cache(cid)["extracted"]
        for doc, f, want, got in fields(d, ex):
            rows.append({"cid": cid, "doc": doc, "field": f, "true": want, "read": got, "ok": _same(want, got), "missing": got is None})
    by_doc = {}
    for r in rows:
        b = by_doc.setdefault(r["doc"], {"n": 0, "ok": 0, "missing": 0})
        b["n"] += 1
        b["ok"] += r["ok"]
        b["missing"] += r["missing"]
    n = len(rows)
    return {"dprs": len(cids), "fields": n, "correct": sum(r["ok"] for r in rows), "accuracy": round(sum(r["ok"] for r in rows) / n, 4) if n else None,
            "missing": sum(r["missing"] for r in rows), "by_doc": by_doc, "wrong": [r for r in rows if not r["ok"]][:40]}


def precision(decisions: list[dict], z: float = 1.645) -> dict:
    """precision of findings from officer decisions: accepted (as is or modified) over decided, with a Wilson 90 % interval, overall and per area"""
    from .calibrate import wilson
    out = {}
    for key in ["all"] + sorted({x["area"] for x in decisions}):
        xs = [x for x in decisions if key == "all" or x["area"] == key]
        k = sum(x["accepted"] for x in xs)
        lo, hi = wilson(k, len(xs), z)
        out[key] = {"decided": len(xs), "accepted": k, "precision": round(k / len(xs), 3) if xs else None, "low": round(lo, 3), "high": round(hi, 3)}
    return out
