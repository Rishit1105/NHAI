"""Package completeness against the deliverables a DPR consultant's terms of reference ask for.

The list follows the deliverables common to NHAI's DPR consultancy terms of reference: the reports, surveys,
designs, drawings, estimates and contract schedules. Volume numbering differs between contracts, so items are
named, not numbered. For each item PRAMAAN looks for, in order:

  1. a separate document of that kind in the package (by its classified role), or
  2. a heading for it in the main report, giving the page, or
  3. nothing: the item is reported missing.

Some items are expected as their own document; when only a section of the main report covers them they are
marked "section only", for the officer to decide whether that is enough.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

# key, deliverable, group, roles that satisfy it as a document, heading pattern in the main report, own document expected
ITEMS: list[tuple[str, str, str, tuple[str, ...], str | None, bool]] = [
    ("main", "Main report", "Reports", ("dpr_main",), None, True),
    ("traffic", "Traffic surveys and forecast", "Surveys", ("traffic_report",), r"traffic\s+(survey|stud|analys|forecast|volume|count)", True),
    ("geotech", "Geotechnical and material investigation", "Surveys", (), r"geotechnical|soil\s+investigation|material(s)?\s+(investigation|survey|source)|borrow\s+(pit|area)s?", False),
    ("topo", "Topographic survey", "Surveys", (), r"topographic(al)?\s+survey|total\s+station|lidar|drone\s+survey", False),
    ("hydro", "Hydrology and drainage design", "Designs", (), r"hydrolog|drainage\s+(design|system|study)|hydraulic\s+(design|calculation)", False),
    ("pavement", "Pavement design", "Designs", ("pavement_report",), r"pavement\s+(design|composition)", False),
    ("geometric", "Geometric design and design standards", "Designs", ("curve_report",), r"design\s+standards|geometric\s+design|horizontal\s+alignment", False),
    ("junction", "Junction design", "Designs", (), r"junction", False),
    ("structures", "Bridge and structure designs (GAD)", "Drawings", ("gad_drawings",), r"general\s+arrangement|structure\s+design|bridge\s+design", True),
    ("plan_profile", "Plan and profile drawings", "Drawings", ("plan_profile",), r"plan\s*(&|and)\s*profile", True),
    ("tcs", "Typical cross-sections", "Drawings", ("tcs_drawings", "tcs_schedule"), r"typical\s+cross[\s-]+section", True),
    ("furniture", "Road furniture, signs and markings", "Drawings", ("furniture_drawings",), r"road\s+furniture|road\s+sign|road\s+marking|signage", False),
    ("alignment", "Design alignment (KML/KMZ)", "Drawings", ("alignment_kml",), None, True),
    ("environment", "Environmental assessment and EMP", "Safeguards", (), r"environment(al)?\s+(impact|assessment|management|screening)|\bEMP\b", False),
    ("social", "Social impact, resettlement and rehabilitation", "Safeguards", (), r"social\s+impact|resettlement|rehabilitation", False),
    ("land", "Land acquisition plan", "Safeguards", (), r"land\s+(acquisition|plan|requirement)|right\s+of\s+way|\bROW\b", False),
    ("utility", "Utility shifting plan", "Safeguards", (), r"utilit(y|ies)\s+(shifting|relocation|shifting\s+plan)", False),
    ("clearances", "Forest, wildlife and other clearances", "Safeguards", (), r"(forest|wildlife)[\s&]+(wildlife\s+)?clearance|clearances?\s+(required|status)|parivesh", False),
    ("safety", "Road safety audit", "Safeguards", (), r"road\s+safety\s+audit|safety\s+audit", False),
    ("cost", "Cost estimate and BOQ", "Estimates", ("cost_estimate",), r"cost\s+estimate|bill\s+of\s+quantit", True),
    ("economic", "Economic and financial analysis", "Estimates", (), r"economic\s+analysis|financial\s+analysis|\bEIRR\b|\bFIRR\b", False),
    ("programme", "Construction programme", "Estimates", (), r"construction\s+(programme|program|schedule|period|methodology)|implementation\s+schedule", False),
    ("sch_a", "Schedule A: site of the project", "Contract schedules", ("schedule_a",), None, True),
    ("sch_b", "Schedule B: development of the project", "Contract schedules", ("schedule_b",), None, True),
    ("sch_c", "Schedule C: project facilities", "Contract schedules", ("schedule_c",), r"project\s+facilities|toll\s+plaza|wayside\s+amenit", True),
    ("sch_d", "Schedule D: specifications and standards", "Contract schedules", ("schedule_d",), None, True),
]


@lru_cache(maxsize=8)
def _lines(path: str, mtime: float) -> tuple[tuple[int, str], ...]:
    """short lines of the report (headings are short), with their page"""
    import pymupdf
    out = []
    with pymupdf.open(path) as d:
        for i, pg in enumerate(d, start=1):
            for line in pg.get_text().splitlines():
                s = line.strip()
                if 4 <= len(s) <= 110:
                    out.append((i, s))
    return tuple(out)


def _find(path: Path | None, pattern: str) -> dict | None:
    if not path or not path.exists():
        return None
    rx = re.compile(pattern, re.I)
    # a numbered or upper-case line is a heading; prefer it over a mention in running text
    best = None
    for page, s in _lines(str(path), path.stat().st_mtime):
        if not rx.search(s):
            continue
        head = bool(re.match(r"^(\d{1,2}(\.\d{1,2}){0,3}\.?\s|chapter|section|annex)", s, re.I)) or s.isupper()
        if head:
            return {"page": page, "text": s, "heading": True}
        best = best or {"page": page, "text": s, "heading": False}
    return best


def check(documents: list[dict]) -> dict:
    by_role: dict[str, list[dict]] = {}
    for d in documents:
        by_role.setdefault(d.get("role") or "unknown", []).append(d)
    main = next(iter(by_role.get("dpr_main") or []), None)
    main_path = Path(main["path"]) if main and main.get("path") else None
    rows = []
    for key, title, group, roles, pattern, own in ITEMS:
        docs = [d for r in roles for d in by_role.get(r, [])]
        if docs:
            rows.append({"key": key, "title": title, "group": group, "status": "document", "own": own,
                         "where": [{"file": d["file"], "title": d.get("title"), "pages": d.get("pages")} for d in docs]})
            continue
        hit = _find(main_path, pattern) if pattern else None
        if hit:
            rows.append({"key": key, "title": title, "group": group, "own": own,
                         "status": "section_only" if own else ("section" if hit["heading"] else "mention"),
                         "where": [{"file": main["file"], "page": hit["page"], "text": hit["text"]}]})
        else:
            rows.append({"key": key, "title": title, "group": group, "status": "missing", "own": own, "where": []})
    score = {s: sum(1 for r in rows if r["status"] == s) for s in ("document", "section", "section_only", "mention", "missing")}
    met = score["document"] + score["section"]
    return {"items": rows, "count": score, "met": met, "of": len(rows),
            "note": "Deliverables common to NHAI DPR terms of reference; volume numbering varies by contract."}
