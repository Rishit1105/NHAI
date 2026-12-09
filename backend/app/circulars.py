"""Circulars: a record of each one, the rule pack that puts it into effect, and what applying it changes on every DPR.

PRAMAAN does not read a circular and decide what it means: an officer records it (number, date, subject, the PDF) and links
the rule pack that carries its changes. Applying it makes that pack active, re-runs the rules on every DPR read here, and keeps
an impact report of which findings appear and which go away. The PDF stays on this machine.
"""
from __future__ import annotations

import hashlib
import json
import re
import time

from . import db
from .config import DATA
from .rules import packs as rpacks

DIR = DATA / "circulars"
ID = re.compile(r"^[a-f0-9]{12}$")


def init():
    with db._lock, db._conn() as c:
        c.execute("""CREATE TABLE IF NOT EXISTS circulars (id TEXT PRIMARY KEY, number TEXT NOT NULL, date TEXT NOT NULL, subject TEXT NOT NULL,
                     issued_by TEXT, pack TEXT, file TEXT, sha256 TEXT, added REAL NOT NULL, added_by TEXT, applied REAL, impact TEXT)""")


def add(number: str, date: str, subject: str, issued_by: str, pack: str | None, pdf: bytes | None, by: str) -> dict:
    init()
    number, subject = number.strip(), subject.strip()
    if not number or not subject:
        raise ValueError("Give the circular's number and subject.")
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", date or ""):
        raise ValueError("Give the date as YYYY-MM-DD.")
    if pack:
        rpacks.load(pack)                       # refuse a pack that does not exist or does not load
    sha = hashlib.sha256(pdf).hexdigest() if pdf else None
    if pdf and not pdf.startswith(b"%PDF"):
        raise ValueError("The file is not a PDF.")
    cid = hashlib.sha1(f"{number}|{date}|{time.time()}".encode()).hexdigest()[:12]
    if pdf:
        DIR.mkdir(parents=True, exist_ok=True)
        (DIR / f"{cid}.pdf").write_bytes(pdf)
    with db._lock, db._conn() as c:
        c.execute("INSERT INTO circulars(id,number,date,subject,issued_by,pack,file,sha256,added,added_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
                  (cid, number, date, subject, issued_by.strip() or None, pack or None, f"{cid}.pdf" if pdf else None, sha, time.time(), by))
    db.log("circular recorded", {"id": cid, "number": number, "date": date, "pack": pack, "sha256": sha}, by)
    return get(cid)


def get(cid: str) -> dict | None:
    init()
    with db._lock, db._conn() as c:
        r = c.execute("SELECT * FROM circulars WHERE id=?", (cid,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["impact"] = json.loads(d["impact"]) if d["impact"] else None
    return d


def all_() -> list[dict]:
    init()
    with db._lock, db._conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM circulars ORDER BY date DESC, added DESC")]
    return [get(i) for i in ids]


def _key(o):
    return (o["rule_id"], o["title"])


def impact(before: dict, after: dict, extracted: dict[str, dict], titles: dict[str, str]) -> dict:
    """findings that appear and go away on each DPR when the pack changes from `before` to `after`"""
    from .rules.engine import run_rules
    rows = []
    for cid, ex in extracted.items():
        a = {_key(o): o for o in run_rules(ex, pack=before)["observations"]}
        b = {_key(o): o for o in run_rules(ex, pack=after)["observations"]}
        add_ = [{"rule": k[0], "title": k[1], "severity": b[k]["severity"]} for k in b if k not in a]
        gone = [{"rule": k[0], "title": k[1], "severity": a[k]["severity"]} for k in a if k not in b]
        sev = [{"rule": k[0], "title": k[1], "from": a[k]["severity"], "to": b[k]["severity"]} for k in a if k in b and a[k]["severity"] != b[k]["severity"]]
        rows.append({"cid": cid, "name": titles.get(cid, cid), "before": len(a), "after": len(b), "added": add_, "removed": gone, "severity_changed": sev})
    return {"dprs": rows, "added": sum(len(r["added"]) for r in rows), "removed": sum(len(r["removed"]) for r in rows),
            "severity_changed": sum(len(r["severity_changed"]) for r in rows)}


def apply(cid: str, extracted: dict[str, dict], titles: dict[str, str], by: str) -> dict:
    c = get(cid)
    if not c:
        raise KeyError(cid)
    if not c["pack"]:
        raise ValueError("This circular has no rule pack to apply. Record the changes in a rule pack first.")
    before_name = rpacks.active_name()
    rep = impact(rpacks.load(before_name), rpacks.load(c["pack"]), extracted, titles)
    rep.update({"from_pack": before_name, "to_pack": c["pack"], "at": time.time()})
    rpacks.activate(c["pack"])
    with db._lock, db._conn() as cn:
        cn.execute("UPDATE circulars SET applied=?, impact=? WHERE id=?", (rep["at"], json.dumps(rep), cid))
    db.log("circular applied", {"id": cid, "number": c["number"], "from_pack": before_name, "to_pack": c["pack"],
                                "added": rep["added"], "removed": rep["removed"], "severity_changed": rep["severity_changed"]}, by)
    return rep


def mentions(cid: str) -> dict:
    """codes and library clauses the circular's own text names, found by matching text on this machine; a suggestion for
    the officer, not a reading of what the circular changes"""
    import pymupdf

    from .code_register import REGISTER, _base, added
    from .rules.codes import CODES
    c = get(cid)
    if not c:
        raise KeyError(cid)
    if not c["file"]:
        return {"codes": [], "clauses": [], "note": "No PDF recorded for this circular."}
    with pymupdf.open(DIR / c["file"]) as d:
        text = " ".join(p.get_text() for p in d)
    flat = re.sub(r"\s+", " ", text)
    norm = re.sub(r"\s*:\s*", ":", flat.upper())

    def where(code: str) -> list[int]:
        base = re.sub(r"\s*:\s*", ":", _base(code).upper())
        return [m.start() for m in re.finditer(re.escape(base) + r"(?![\d])", norm)]
    codes = sorted({code for code, _, _ in REGISTER if where(code)} | {_base(v["code"]) for v in list(CODES.values()) + list(added().values()) if where(v["code"].split("/")[0])})
    clauses = []
    for k, v in [*CODES.items(), *added().items()]:
        nums = re.findall(r"\d+(?:\.\d+)+", v.get("clause") or "")
        hits = [i for part in v["code"].split("/") for i in where(part)]
        if nums and hits and any(re.search(r"(?<![\d.])" + re.escape(n) + r"(?!\d|\.\d)", norm[max(0, i - 50): i + 400]) for i in hits for n in nums):
            clauses.append({"id": k, "code": v["code"], "clause": v["clause"], "title": v["title"]})
    return {"codes": codes, "clauses": clauses, "note": "Found by matching the circular's text. PRAMAAN does not decide what a circular changes."}
