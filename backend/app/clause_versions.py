"""Versioned clause records. Version 1 of every clause is the record built into app/rules/codes.py. An admin may record a
later version of its wording (code and edition, clause number, title, text, where it was verified) with a note saying why;
every version is kept, numbered and written to the audit chain. Findings cite the latest version and say which one.

The numbers the rules test against (`values`) are not edited here: a changed limit goes through a rule pack, so the rule
engine's fingerprint changes with it.
"""
from __future__ import annotations

import hashlib
import json
import time

from . import db

FIELDS = ("code", "clause", "title", "text", "verified_from", "effective_from")
_cache: dict[str, list[dict]] | None = None


def init():
    with db._lock, db._conn() as c:
        c.execute("""CREATE TABLE IF NOT EXISTS clause_versions (clause_id TEXT NOT NULL, version INTEGER NOT NULL, record TEXT NOT NULL,
                     note TEXT NOT NULL, by TEXT, at REAL NOT NULL, sha TEXT NOT NULL, PRIMARY KEY (clause_id, version))""")


def _builtin(cid: str) -> dict:
    from .code_register import added
    from .rules.codes import CODES
    if cid in CODES:
        c = CODES[cid]
        return {"version": 1, "record": {k: c.get(k) for k in FIELDS}, "note": "Built in", "by": None, "at": None}
    a = added()[cid]
    return {"version": 1, "record": {k: a.get(k) for k in FIELDS}, "note": "Added by an officer", "by": a["added_by"], "at": a["added_at"]}


def _load() -> dict[str, list[dict]]:
    global _cache
    if _cache is None:
        init()
        out: dict[str, list[dict]] = {}
        with db._lock, db._conn() as c:
            for r in c.execute("SELECT * FROM clause_versions ORDER BY clause_id, version"):
                out.setdefault(r["clause_id"], []).append({"version": r["version"], "record": json.loads(r["record"]), "note": r["note"], "by": r["by"], "at": r["at"], "sha": r["sha"]})
        _cache = out
    return _cache


def history(cid: str) -> list[dict]:
    from .code_register import added
    from .rules.codes import CODES
    if cid not in CODES and cid not in added():
        raise KeyError(cid)
    return [_builtin(cid), *_load().get(cid, [])]


def current(cid: str) -> dict | None:
    """the latest record and its version number, or None when only the built-in exists"""
    try:
        v = _load().get(cid)
    except Exception:            # no database yet (e.g. a bare import in a script)
        return None
    return v[-1] if v else None


def save(cid: str, record: dict, note: str, by: str) -> dict:
    global _cache
    h = history(cid)
    note = (note or "").strip()
    if len(note) < 8:
        raise ValueError("Say why the clause changed and where the new wording comes from (at least a few words).")
    extra = set(record) - set(FIELDS)
    if extra:
        raise ValueError(f"Only {', '.join(FIELDS)} can be changed here. Limits the rules test change through a rule pack.")
    new = {**h[-1]["record"], **{k: (str(v).strip() or None) if v is not None else None for k, v in record.items()}}
    for k in ("code", "clause", "title", "text"):
        if not new.get(k):
            raise ValueError(f"{k} cannot be empty.")
    if not new.get("verified_from"):
        raise ValueError("Say where this wording was verified (document, page or table). PRAMAAN keeps no clause text it cannot trace.")
    if new == h[-1]["record"]:
        raise ValueError("Nothing changed.")
    v = h[-1]["version"] + 1
    at = time.time()
    sha = hashlib.sha256(json.dumps({"id": cid, "v": v, "record": new}, sort_keys=True).encode()).hexdigest()
    with db._lock, db._conn() as c:
        c.execute("INSERT INTO clause_versions VALUES (?,?,?,?,?,?,?)", (cid, v, json.dumps(new), note, by, at, sha))
    _cache = None
    db.log("clause version recorded", {"clause": cid, "version": v, "sha256": sha, "note": note,
                                       "changed": sorted(k for k in FIELDS if new.get(k) != h[-1]["record"].get(k))}, by)
    return {"version": v, "record": new, "note": note, "by": by, "at": at, "sha": sha}


def revert(cid: str, to: int, by: str) -> dict:
    h = history(cid)
    old = next((x for x in h if x["version"] == to), None)
    if not old:
        raise KeyError(f"{cid} v{to}")
    return save(cid, old["record"], f"Restored the wording of version {to}.", by)


def reset_cache():
    global _cache
    _cache = None
