"""The codes PRAMAAN's appraisal is meant to cover, and the clauses an officer adds from them.

The register lists each code by number and title only: no edition, clause or text is assumed. A clause enters the library
in one of two ways: built in (app/rules/codes.py, each with where it was verified) or added here by an officer, who must
give the wording and where it was verified. Added clauses keep versions and an audit entry like the built-in ones; no rule
uses them until a rule is written for them.
"""
from __future__ import annotations

import hashlib
import json
import re
import time

from . import db

TITLE_NOTE = "Title as commonly cited; check the edition and title against the publication."
REGISTER = [
    ("IRC:SP:73", "Manual of Specifications and Standards for Two Laning of Highways with Paved Shoulder", "Manuals"),
    ("IRC:SP:84", "Manual of Specifications and Standards for Four Laning of Highways", "Manuals"),
    ("IRC:SP:87", "Manual of Specifications and Standards for Six Laning of Highways", "Manuals"),
    ("IRC:SP:99", "Manual of Specifications and Standards for Expressways", "Manuals"),
    ("IRC:73", "Geometric Design Standards for Rural (Non-Urban) Highways", "Geometry"),
    ("IRC:37", "Guidelines for the Design of Flexible Pavements", "Pavement"),
    ("IRC:58", "Guidelines for the Design of Plain Jointed Rigid Pavements for Highways", "Pavement"),
    ("IRC:SP:13", "Guidelines for the Design of Small Bridges and Culverts", "Drainage and hydrology"),
    ("IRC:SP:42", "Guidelines on Road Drainage", "Drainage and hydrology"),
    ("IRC:SP:88", "Manual on Road Safety Audit", "Safety"),
    ("IRC:67", "Code of Practice for Road Signs", "Signs and markings"),
    ("IRC:35", "Code of Practice for Road Markings", "Signs and markings"),
    ("IRC:SP:41", "Guidelines for the Design of At-Grade Intersections in Rural and Urban Areas", "Junctions"),
    ("IRC:5", "Standard Specifications and Code of Practice for Road Bridges, Section I: General Features of Design", "Bridges"),
    ("IRC:6", "Standard Specifications and Code of Practice for Road Bridges, Section II: Loads and Load Combinations", "Bridges"),
    ("IRC:112", "Code of Practice for Concrete Road Bridges", "Bridges"),
    ("IS 1893 (Part 1)", "Criteria for Earthquake Resistant Design of Structures", "Bridges"),
]


def _base(code: str) -> str:
    """'IRC:SP:84-2019' and 'IRC:SP:84' are the same code for counting"""
    return re.sub(r"\s*[-–]\s*(19|20)\d{2}$", "", code.strip())


def init():
    with db._lock, db._conn() as c:
        c.execute("CREATE TABLE IF NOT EXISTS clauses_added (id TEXT PRIMARY KEY, record TEXT NOT NULL, by TEXT, at REAL NOT NULL)")


def added() -> dict[str, dict]:
    init()
    with db._lock, db._conn() as c:
        return {r["id"]: {**json.loads(r["record"]), "added_by": r["by"], "added_at": r["at"]} for r in c.execute("SELECT * FROM clauses_added ORDER BY at")}


def add(rec: dict, by: str) -> dict:
    from .clause_versions import FIELDS
    from .rules.codes import CODES
    rec = {k: (str(rec.get(k) or "").strip() or None) for k in FIELDS}
    for k in ("code", "clause", "title", "text"):
        if not rec[k]:
            raise ValueError(f"Give the clause's {k}.")
    if not rec["verified_from"]:
        raise ValueError("Say where the wording was verified: the publication, its edition and the page. PRAMAAN keeps no clause it cannot trace.")
    if len(rec["text"]) < 20:
        raise ValueError("Copy the clause's wording (or a faithful short excerpt) from the code.")
    same = lambda c: _base(c["code"]) == _base(rec["code"]) and c["clause"].lower().replace(" ", "") == rec["clause"].lower().replace(" ", "")  # noqa: E731
    if any(same(c) for c in list(CODES.values()) + list(added().values())):
        raise ValueError("That clause is already in the library. Record a new version of it instead.")
    cid = "OFC-" + hashlib.sha1(f"{rec['code']}|{rec['clause']}".encode()).hexdigest()[:8].upper()
    at = time.time()
    with db._lock, db._conn() as c:
        c.execute("INSERT INTO clauses_added VALUES (?,?,?,?)", (cid, json.dumps(rec), by, at))
    db.log("clause added", {"id": cid, "code": rec["code"], "clause": rec["clause"], "verified_from": rec["verified_from"]}, by)
    return {"id": cid, **rec, "added_by": by, "added_at": at}


def register() -> list[dict]:
    from .rules.codes import CODES
    have: dict[str, int] = {}
    for c in list(CODES.values()) + list(added().values()):
        for part in {_base(x) for x in c["code"].split("/")}:          # "IRC:73 / IRC:38" counts for both
            have[part] = have.get(part, 0) + 1
    return [{"code": code, "title": title, "group": group, "clauses": have.get(code, 0), "note": TITLE_NOTE} for code, title, group in REGISTER]
