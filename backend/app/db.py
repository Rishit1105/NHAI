"""Officer review workflow and a tamper-evident audit trail (SQLite).

Each audit row stores the SHA-256 of the row before it together with its own content. Changing, deleting or reordering any row
breaks every hash after it, which verify() reports. It shows tampering; it cannot stop someone who can rewrite the whole file,
so the latest hash is also shown to be written down or sent elsewhere.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
import time

from .config import DB_PATH

_lock = threading.Lock()


def _conn():
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    return c


def init():
    with _lock, _conn() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS review (
            obs_id TEXT PRIMARY KEY, status TEXT, severity TEXT, comment TEXT, officer TEXT, updated REAL);
        CREATE TABLE IF NOT EXISTS audit (
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, obs_id TEXT, action TEXT, officer TEXT, detail TEXT);
        CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY, created REAL, status TEXT, name TEXT, summary TEXT);
        CREATE TABLE IF NOT EXISTS draft (
            obs_id TEXT PRIMARY KEY, hash TEXT, model TEXT, text TEXT, ts REAL);
        CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
        """)
        cols = {r[1] for r in c.execute("PRAGMA table_info(audit)")}
        if "hash" not in cols:
            c.execute("ALTER TABLE audit ADD COLUMN prev TEXT")
            c.execute("ALTER TABLE audit ADD COLUMN hash TEXT")
        # rows written before the chain existed are sealed once, and the time that was done is kept
        loose = c.execute("SELECT * FROM audit WHERE hash IS NULL ORDER BY id").fetchall()
        if loose:
            prev = _last(c)
            for row in loose:
                h = _hash(prev, dict(row))
                c.execute("UPDATE audit SET prev=?, hash=? WHERE id=?", (prev, h, row["id"]))
                prev = h
            c.execute("INSERT OR IGNORE INTO meta(k,v) VALUES('chain_sealed', ?)", (json.dumps({"ts": time.time(), "rows": len(loose)}),))


GENESIS = "0" * 64


def _hash(prev: str, row: dict) -> str:
    body = json.dumps([row["id"], row["ts"], row["obs_id"], row["action"], row["officer"], row["detail"]], ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256((prev + body).encode()).hexdigest()


def _last(c) -> str:
    r = c.execute("SELECT hash FROM audit WHERE hash IS NOT NULL ORDER BY id DESC LIMIT 1").fetchone()
    return r["hash"] if r else GENESIS


def _append(c, ts: float, obs_id, action: str, officer: str, detail: str):
    prev = _last(c)
    cur = c.execute("INSERT INTO audit(ts,obs_id,action,officer,detail,prev) VALUES(?,?,?,?,?,?)", (ts, obs_id, action, officer, detail, prev))
    row = {"id": cur.lastrowid, "ts": ts, "obs_id": obs_id, "action": action, "officer": officer, "detail": detail}
    c.execute("UPDATE audit SET hash=? WHERE id=?", (_hash(prev, row), cur.lastrowid))


def verify() -> dict:
    """walk the chain from the start; the first row whose hash does not follow is where it was changed"""
    with _lock, _conn() as c:
        rows = c.execute("SELECT * FROM audit ORDER BY id").fetchall()
        sealed = c.execute("SELECT v FROM meta WHERE k='chain_sealed'").fetchone()
    prev, broken = GENESIS, None
    for row in rows:
        if row["prev"] != prev or row["hash"] != _hash(prev, dict(row)):
            broken = {"id": row["id"], "ts": row["ts"], "why": "its link to the row before is wrong" if row["prev"] != prev else "its content was changed"}
            break
        prev = row["hash"]
    return {"ok": broken is None, "rows": len(rows), "head": prev if broken is None else None, "broken": broken, "sealed": json.loads(sealed["v"]) if sealed else None}


def get_reviews() -> dict:
    with _lock, _conn() as c:
        return {r["obs_id"]: dict(r) for r in c.execute("SELECT * FROM review")}


def set_review(obs_id: str, status: str, officer: str, comment: str = "", severity: str | None = None, prev: dict | None = None):
    now = time.time()
    with _lock, _conn() as c:
        c.execute("INSERT INTO review(obs_id,status,severity,comment,officer,updated) VALUES(?,?,?,?,?,?) "
                  "ON CONFLICT(obs_id) DO UPDATE SET status=excluded.status, severity=excluded.severity, comment=excluded.comment, "
                  "officer=excluded.officer, updated=excluded.updated", (obs_id, status, severity, comment, officer, now))
        _append(c, now, obs_id, status, officer, json.dumps({"comment": comment, "severity": severity, "previous": prev}))
    return {"obs_id": obs_id, "status": status, "severity": severity, "comment": comment, "officer": officer, "updated": now}


def audit(limit=200, obs_id=None):
    with _lock, _conn() as c:
        if obs_id:
            rows = c.execute("SELECT * FROM audit WHERE obs_id=? ORDER BY id DESC LIMIT ?", (obs_id, limit))
        else:
            rows = c.execute("SELECT * FROM audit ORDER BY id DESC LIMIT ?", (limit,))
        return [dict(r) for r in rows]


def log(action: str, detail: dict, officer="system"):
    with _lock, _conn() as c:
        _append(c, time.time(), None, action, officer, json.dumps(detail))


def get_draft(obs_id: str, hash_: str) -> dict | None:
    """a saved draft, unless the finding has changed since it was written"""
    with _lock, _conn() as c:
        r = c.execute("SELECT * FROM draft WHERE obs_id=? AND hash=?", (obs_id, hash_)).fetchone()
        return dict(r) if r else None


def set_draft(obs_id: str, hash_: str, model: str, text: str, ts: float):
    with _lock, _conn() as c:
        c.execute("INSERT OR REPLACE INTO draft(obs_id,hash,model,text,ts) VALUES(?,?,?,?,?)", (obs_id, hash_, model, text, ts))


def received(cids: list[str]) -> dict:
    """when each DPR was first opened; the first call for a DPR records now"""
    now = time.time()
    with _lock, _conn() as c:
        for cid in cids:
            c.execute("INSERT OR IGNORE INTO meta(k,v) VALUES(?,?)", (f"received:{cid}", json.dumps(now)))
        return {r["k"][9:]: json.loads(r["v"]) for r in c.execute("SELECT k,v FROM meta WHERE k LIKE 'received:%'")}


def get_setting(k: str, default=None):
    with _lock, _conn() as c:
        r = c.execute("SELECT v FROM meta WHERE k=?", (f"setting:{k}",)).fetchone()
        return json.loads(r["v"]) if r else default


def set_setting(k: str, v):
    with _lock, _conn() as c:
        c.execute("INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)", (f"setting:{k}", json.dumps(v)))

