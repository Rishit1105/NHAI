"""How careful each DPR consultant was, from what the review of their DPRs found.

Points lost = findings weighted by severity, per 1,000 checks run, so a long DPR is not marked down for its length. Findings
the officer rejected do not count. Where a revised DPR is loaded, the share of findings fixed is shown beside it.
"""
from __future__ import annotations

import re
from collections import Counter, defaultdict

from . import revisions
from .evidence import find_file
from .twin.model import _review_cache, is_synthetic, list_corridors

POINTS = {"Critical": 10.0, "Major": 4.0, "Minor": 1.0, "Advisory": 0.25}
UNKNOWN = "Consultant not named"


def consultant_of(review: dict, cid: str) -> str:
    """from the drawings' title block, else the main report's "prepared by" """
    names = Counter()
    for role in ("gad_drawings", "tcs_drawings"):
        for s in (review["extracted"].get(role) or {}).get("sheets") or []:
            v = ((s.get("fields") or {}).get("consultant") or {}).get("value")
            if v:
                names[v.strip()] += 1
    if names:
        return names.most_common(1)[0][0]
    import pymupdf
    for d in review["package"]["documents"]:
        path = find_file(d["file"], cid) if d["role"] == "dpr_main" else None
        if path:
            doc = pymupdf.open(path)
            text = " ".join(doc[i].get_text() for i in range(min(3, doc.page_count)))
            if m := re.search(r"[Pp]repared\s+by\s*:?\s+([A-Z][^.\n]{3,60})", text):
                return m[1].strip()
    return UNKNOWN


def _dpr(cid: str, name: str, r: dict, reviews: dict) -> dict:
    sev, rules, areas = Counter(), Counter(), Counter()
    for o in r["observations"]:
        rv = reviews.get(o["id"]) or {}
        if rv.get("status") == "rejected":
            continue
        s = rv.get("severity") or o["severity"]
        sev[s] += 1
        rules[(o["rule_id"], o["rule_title"])] += 1
        areas[o["area_label"]] += POINTS[s]
    checks = r["summary"]["checks"]
    return {"cid": cid, "name": name, "synthetic": is_synthetic(cid), "checks": checks, "by_severity": dict(sev), "points": sum(POINTS[s] * n for s, n in sev.items()), "rules": rules, "areas": areas}


def _answers(cid: str, reviews: dict) -> dict | None:
    """what became of the findings in the latest revision"""
    vs = [v["id"] for v in revisions.versions(cid)]
    new = next((v for v in reversed(vs) if v != cid and v.startswith(f"{cid}-r")), None)
    if not new or cid not in vs:
        return None
    n = revisions.compare(cid, new, reviews)["counts"]
    asked = sum(v for k, v in n.items() if k not in ("new", "withdrawn"))
    return {"asked": asked, "fixed": n.get("fixed", 0), "left": n.get("open", 0) + n.get("changed", 0), "added": n.get("new", 0)}


def scorecard(reviews: dict, rows: list[tuple] | None = None) -> dict:
    """rows: (cid, corridor name, review), for tests"""
    if rows is None:
        rows = []
        for c in list_corridors():
            try:
                rows.append((c["id"], c["name"], _review_cache(c["id"])))
            except Exception:
                continue
    groups = defaultdict(list)
    for cid, name, r in rows:
        groups[consultant_of(r, cid)].append(_dpr(cid, name, r, reviews))
    every = Counter()
    out = []
    for who, dprs in groups.items():
        checks = sum(d["checks"] for d in dprs)
        rules = sum((d["rules"] for d in dprs), Counter())
        for k in rules:
            every[k] += 1
        ans = [a for d in dprs if (a := _answers(d["cid"], reviews))]
        lost = 1000 * sum(d["points"] for d in dprs) / max(1, checks)
        sev = sum((Counter(d["by_severity"]) for d in dprs), Counter())
        areas = sum((d["areas"] for d in dprs), Counter())
        out.append({"consultant": who, "synthetic": all(d["synthetic"] for d in dprs), "lost": round(lost, 1), "checks": checks, "findings": sum(sev.values()), "by_severity": dict(sev),
                    "dprs": [{k: d[k] for k in ("cid", "name", "synthetic")} for d in dprs], "areas": [{"area": a, "points": round(p, 2)} for a, p in areas.most_common()],
                    "repeats": [{"rule_id": k[0], "title": k[1], "count": n} for k, n in rules.most_common(5)],
                    "revision": {k: sum(a[k] for a in ans) for k in ans[0]} if ans else None})
    out.sort(key=lambda x: x["lost"])
    for i, x in enumerate(out, 1):
        x["rank"] = i
    return {"consultants": out, "points": POINTS,
            "common": [{"rule_id": k[0], "title": k[1], "consultants": n} for k, n in every.most_common(6) if n > 1]}
