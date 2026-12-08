"""Officer review workflow & immutable audit trail (SQLite)."""
from __future__ import annotations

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
        """)


def get_reviews() -> dict:
    with _lock, _conn() as c:
        return {r["obs_id"]: dict(r) for r in c.execute("SELECT * FROM review")}


def set_review(obs_id: str, status: str, officer: str, comment: str = "", severity: str | None = None, prev: dict | None = None):
    now = time.time()
    with _lock, _conn() as c:
        c.execute("INSERT INTO review(obs_id,status,severity,comment,officer,updated) VALUES(?,?,?,?,?,?) "
                  "ON CONFLICT(obs_id) DO UPDATE SET status=excluded.status, severity=excluded.severity, comment=excluded.comment, "
                  "officer=excluded.officer, updated=excluded.updated", (obs_id, status, severity, comment, officer, now))
        c.execute("INSERT INTO audit(ts,obs_id,action,officer,detail) VALUES(?,?,?,?,?)",
                  (now, obs_id, status, officer, json.dumps({"comment": comment, "severity": severity, "previous": prev})))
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
        c.execute("INSERT INTO audit(ts,obs_id,action,officer,detail) VALUES(?,?,?,?,?)", (time.time(), None, action, officer, json.dumps(detail)))


def get_draft(obs_id: str, hash_: str) -> dict | None:
    """a saved draft, unless the finding has changed since it was written"""
    with _lock, _conn() as c:
        r = c.execute("SELECT * FROM draft WHERE obs_id=? AND hash=?", (obs_id, hash_)).fetchone()
        return dict(r) if r else None


def set_draft(obs_id: str, hash_: str, model: str, text: str, ts: float):
    with _lock, _conn() as c:
        c.execute("INSERT OR REPLACE INTO draft(obs_id,hash,model,text,ts) VALUES(?,?,?,?,?)", (obs_id, hash_, model, text, ts))
