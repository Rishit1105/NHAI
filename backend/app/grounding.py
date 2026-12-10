"""Evidence gate, severity rationale and root-cause grouping.

NHAI asks that every observation carry its evidence (document, chapter, page, table or drawing, the value
read from the DPR, the clause relied on) and a suggested compliance action, with nothing asserted that the
sources do not support. `ground` checks each observation against those seven points; an observation that
misses any of them is kept, but goes to a "needs evidence" queue instead of the register, so an officer
sees what is unsupported rather than having it silently dropped.

`why` states, from the rule's own figures, why a finding carries its severity. `group` folds a defect that
repeats at many chainages into one issue with its instances.
"""
from __future__ import annotations

import hashlib
import re
from collections import Counter

POINTS = [
    ("document", "Document"),
    ("chapter", "Chapter or section"),
    ("page", "Page, sheet or cell"),
    ("table", "Table or drawing"),
    ("found", "Value found in the DPR"),
    ("requirement", "Requirement and clause"),
    ("action", "Suggested action"),
]

MEANING = {
    "Critical": "affects approval: safety or a mandatory limit of the code or contract is not met",
    "Major": "must be corrected before approval, but does not on its own stop it",
    "Minor": "to be corrected; no effect on approval",
    "Advisory": "for the officer's attention; no correction may be needed",
}


def _has(v) -> bool:
    return v is not None and v != "" and v != [] and v != {}


def ground(o: dict) -> dict:
    ev = o.get("evidence") or []
    req = o.get("requirement") or {}
    got = {
        "document": any(_has(e.get("doc_title") or e.get("file")) for e in ev),
        "chapter": any(_has(e.get("chapter")) for e in ev),
        "page": any(_has(e.get("page")) or _has(e.get("cell")) or e.get("doc") == "alignment_kml" for e in ev),
        "table": any(_has(e.get("table")) for e in ev),
        # a row or passage quoted from the DPR is what was found, even when no single number was pulled out
        "found": _has(o.get("extracted")) or any(_has(e.get("value")) or _has(e.get("row_text")) for e in ev),
        "requirement": _has(req.get("code")) and _has(req.get("clause")) and (_has(o.get("expected")) or _has(req.get("text"))),
        "action": _has(o.get("action")),
    }
    missing = [label for key, label in POINTS if not got[key]]
    return {"points": got, "score": sum(got.values()), "of": len(POINTS), "complete": not missing, "missing": missing}


def _num(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    m = re.search(r"-?\d+(?:\.\d+)?", str(v or "").replace(",", ""))
    return float(m.group(0)) if m else None


def why(o: dict) -> dict:
    """the reasons for the severity, built from the finding's own values; never a new claim"""
    sev = o.get("severity")
    out = {"severity": sev, "meaning": MEANING.get(sev, ""), "margin": None, "set_by": f"rule {o.get('rule_id')}"}
    f, r = _num(o.get("extracted")), _num(o.get("expected"))
    if f is not None and r is not None and r != 0 and not isinstance(o.get("extracted"), dict):
        out["margin"] = {"found": f, "required": r, "difference": round(f - r, 3), "percent": round((f - r) / abs(r) * 100, 1)}
    for t in o.get("tags") or []:
        if "rule pack" in t:
            out["set_by"] = t
    return out


_NUM = re.compile(r"\d+\+\d{3}(?:\.\d+)?|\d[\d,]*(?:\.\d+)?")


def template(title: str) -> str:
    """the title with its chainages and figures blanked, so repeats of one defect compare equal"""
    return re.sub(r"\s+", " ", _NUM.sub("#", title)).strip()


SEV = {"Critical": 0, "Major": 1, "Minor": 2, "Advisory": 3}


def group(observations: list[dict]) -> list[dict]:
    """one entry per (rule, title pattern); entries of one are kept as single issues"""
    buckets: dict[tuple, list[dict]] = {}
    for o in observations:
        buckets.setdefault((o["rule_id"], template(o["title"])), []).append(o)
    out = []
    for (rid, tpl), obs in buckets.items():
        obs = sorted(obs, key=lambda o: (o.get("ch_from") is None, o.get("ch_from") or 0))
        chs = [x for o in obs for x in (o.get("ch_from"), o.get("ch_to")) if x is not None]
        sev = min((o.get("severity_final") or o["severity"] for o in obs), key=lambda s: SEV.get(s, 9))
        status = Counter(o.get("status", "pending_review") for o in obs)
        out.append({
            "id": "GRP-" + hashlib.sha1(f"{rid}|{tpl}".encode()).hexdigest()[:8].upper(),
            "rule_id": rid, "rule_title": obs[0].get("rule_title"), "pattern": tpl,
            "title": obs[0]["title"] if len(obs) == 1 else f"{obs[0].get('rule_title')}: {len(obs)} places",
            "example": obs[0]["title"], "severity": sev, "count": len(obs), "area": obs[0].get("area"),
            "ch_from": min(chs) if chs else None, "ch_to": max(chs) if chs else None,
            "obs": [o["id"] for o in obs], "status": dict(status),
            "decided": sum(n for s, n in status.items() if s != "pending_review"),
        })
    out.sort(key=lambda g: (SEV.get(g["severity"], 9), -g["count"]))
    return out
