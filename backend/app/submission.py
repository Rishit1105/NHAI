"""What the hackathon asked for, where it is, and what is still short. Shown on the Submission page."""
from __future__ import annotations

import json
from pathlib import Path

from .config import ROOT

DOCS = ROOT / "docs"
FILES = {
    "concept-note": ("01_Concept_Note.pdf", "Concept note", "The problem, the solution and where it would be used", 1),
    "technical": ("02_Technical_Documentation.pdf", "Technical documentation", "How it works, every rule, how to run it, and its limits", 4),
    "accuracy": ("03_Accuracy_Assessment.pdf", "Accuracy assessment", "What was measured, how, and what the figures do not show", 4),
    "samples": ("04_Sample_Outputs/Sample_Outputs.pdf", "Sample outputs", "Ten findings, each with its evidence", 3),
    "register-pdf": ("04_Sample_Outputs/observation_register.pdf", "Observation register, PDF", "Every finding, for printing", 3),
    "register-xlsx": ("04_Sample_Outputs/observation_register.xlsx", "Observation register, Excel", "Every finding, filterable", 3),
    "register-json": ("04_Sample_Outputs/observation_register.json", "Observation register, JSON", "Every finding, for other systems", 3),
    "demo": ("05_Demo_Script.pdf", "Demo script", "Five minutes, step by step", 2),
    "project-report": ("PRAMAAN_Project_Report.pdf", "Project report", "The full project report: problem, solution, integration, feasibility, impact and team", 4),
    "technical-report": ("PRAMAAN_Technical_Report.pdf", "Technical report", "Architecture, every rule, data model, interfaces, operations and measurements", 4),
    "adoption": ("07_Adoption_Plan.pdf", "Adoption plan", "How NHAI runs it on its own servers and systems, with measured sizing", 4),
}
# (group, requirement, done | partial, what meets it, what is short, page in the app)
MATRIX = [
    ("Areas", "i. Automated information extraction", "done", "Reports, schedules, drawings, BOQs and cost estimates, each value with its source; scanned pages are read by local OCR (all 216 report values on synthetic scans)", "Scanned schedule tables read less well: 57% of their values match the text-layer read", "/review/extract"),
    ("Areas", "ii. Technical validation", "partial", "Geometry, clearances, pavement and medians against IRC and contract limits", "Two-, four- and six-lane limits are verified from IRC:SP:84 and SP:87; expressway limits (IRC:SP:99-2013) are not added yet; an expressway DPR is checked against the national-highway limits only", "/review/technical"),
    ("Areas", "iii. Technical schedule validation", "done", "Schedules against reports, drawings and each other", "", "/review/schedules"),
    ("Areas", "iv. Completeness and consistency", "done", "Missing drawings, unmatched totals, and figures that differ between documents", "", "/review/completeness"),
    ("Areas", "v. Review observations", "done", "Deficiency, evidence, source, requirement and action", "", "/observations"),
    ("Characteristics", "Every observation linked to its evidence", "done", "Document, page, table or drawing, with the value marked", "", "/observations"),
    ("Characteristics", "Classified by severity", "done", "Critical, Major, Minor and Advisory; an officer can re-grade", "", "/observations"),
    ("Characteristics", "No unsupported assertions", "done", "Fixed rules raise findings, each with its clause; every value in the clause register is read from the code text (lane capacity IRC:64-1990, zone factors IS 1893 Table 2); model wording in observations and chat answers is checked, and any figure not in the sources is named", "", "/codes"),
    ("Characteristics", "Assists, and is marked for officer review", "done", "Every finding is pending until an officer decides", "", "/observations"),
    ("Pain points", "Review is sample-based", "done", "A map of what was read and checked on every page", "", "/coverage"),
    ("Pain points", "Quality depends on the reviewer", "done", "The same DPR always gives the same findings", "", "/accuracy"),
    ("Pain points", "Codes keep changing", "done", "Versioned clauses behind the rules; a circular can be uploaded and the findings it changes are shown", "", "/codes"),
    ("Pain points", "Quantities and costs are sampled", "done", "Every BOQ line is checked; repeats are found and main quantities worked out again", "", "/review/cost"),
]
DELIVERABLES = [(1, "Concept note"), (2, "Working prototype"), (3, "Sample outputs"), (4, "Technical documentation"), (5, "Source code")]


def path(key: str) -> Path | None:
    f = DOCS / FILES[key][0] if key in FILES else None
    return f if f and f.exists() else None


def summary() -> dict:
    nums = DOCS / "numbers.json"
    files = [{"key": k, "title": t, "about": a, "deliverable": d, "type": f.rsplit(".", 1)[1].upper(), "size": p.stat().st_size if (p := path(k)) else None}
             for k, (f, t, a, d) in FILES.items()]
    return {"deliverables": [{"no": n, "title": t} for n, t in DELIVERABLES], "files": files,
            "matrix": [dict(zip(("group", "requirement", "status", "met", "short", "page"), r)) for r in MATRIX],
            "numbers": json.loads(nums.read_text()) if nums.exists() else None}
