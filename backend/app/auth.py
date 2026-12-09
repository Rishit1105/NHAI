"""Sign-in and roles, kept on this machine.

While no user exists, sign-in is off and everyone acts as an admin: the demo works as before. The first user is added from
the command line (scripts/users.py), never from the web, so nobody can claim an open server. From then on every API call needs
a session, and each change needs a role:

    viewer   reads everything
    officer  also decides findings, drafts memos and uploads DPRs
    admin    also changes rule packs, the review deadline and re-checks every DPR

Passwords are stored as PBKDF2-SHA256 with a random salt. Sessions are random tokens in an HttpOnly cookie, kept 12 hours.
Adding, removing and signing in are written to the hash-chained audit log.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import time

from fastapi import HTTPException, Request

from . import db

ROLES = ("viewer", "officer", "admin")
RANK = {r: i for i, r in enumerate(ROLES)}
COOKIE = "pramaan_session"
TTL = 12 * 3600
ITER = 240_000
NAME = re.compile(r"^[A-Za-z][A-Za-z0-9 ._-]{1,39}$")
OPEN = {"name": None, "role": "admin", "open": True}


_READY: set = set()


def init():
    _READY.add(str(db.DB_PATH))
    with db._lock, db._conn() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY, role TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, name TEXT NOT NULL, expires REAL NOT NULL);
        """)


def _hash(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), ITER).hex()


def _ensure():
    if str(db.DB_PATH) not in _READY:
        init()


def enabled() -> bool:
    _ensure()
    with db._lock, db._conn() as c:
        return c.execute("SELECT 1 FROM users LIMIT 1").fetchone() is not None


def add_user(name: str, role: str, password: str, by: str = "command line"):
    _ensure()
    if not NAME.match(name or ""):
        raise ValueError("name: 2 to 40 letters, digits, spaces, dots, hyphens or underscores, starting with a letter")
    if role not in ROLES:
        raise ValueError(f"role: one of {', '.join(ROLES)}")
    if len(password or "") < 10:
        raise ValueError("password: at least 10 characters")
    salt = secrets.token_hex(16)
    with db._lock, db._conn() as c:
        c.execute("INSERT INTO users(name,role,salt,hash,created) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET role=excluded.role, salt=excluded.salt, hash=excluded.hash",
                  (name, role, salt, _hash(password, salt), time.time()))
        c.execute("DELETE FROM sessions WHERE name=?", (name,))
    db.log("user set", {"name": name, "role": role}, by)


def remove_user(name: str, by: str = "command line") -> bool:
    _ensure()
    with db._lock, db._conn() as c:
        n = c.execute("DELETE FROM users WHERE name=?", (name,)).rowcount
        c.execute("DELETE FROM sessions WHERE name=?", (name,))
    if n:
        db.log("user removed", {"name": name}, by)
    return bool(n)


def users() -> list[dict]:
    _ensure()
    with db._lock, db._conn() as c:
        return [{"name": r["name"], "role": r["role"], "created": r["created"]} for r in c.execute("SELECT name, role, created FROM users ORDER BY name")]


def login(name: str, password: str) -> str | None:
    _ensure()
    with db._lock, db._conn() as c:
        r = c.execute("SELECT * FROM users WHERE name=?", (name,)).fetchone()
    ok = bool(r) and hmac.compare_digest(_hash(password, r["salt"]), r["hash"])
    if not r:
        _hash(password, "00" * 16)          # take as long as a real check, so names cannot be probed by timing
    db.log("sign-in" if ok else "sign-in refused", {"name": name}, name if ok else "unknown")
    if not ok:
        return None
    token = secrets.token_urlsafe(32)
    with db._lock, db._conn() as c:
        c.execute("DELETE FROM sessions WHERE expires < ?", (time.time(),))
        c.execute("INSERT INTO sessions(token,name,expires) VALUES(?,?,?)", (token, name, time.time() + TTL))
    return token


def logout(token: str | None):
    if token:
        with db._lock, db._conn() as c:
            c.execute("DELETE FROM sessions WHERE token=?", (token,))


def _token(req: Request) -> str | None:
    h = req.headers.get("authorization") or ""
    return h[7:] if h.lower().startswith("bearer ") else req.cookies.get(COOKIE)


def who(req: Request) -> dict | None:
    """the signed-in user, OPEN when sign-in is off, None when it is on and nobody is signed in"""
    if not enabled():
        return OPEN
    t = _token(req)
    if not t:
        return None
    with db._lock, db._conn() as c:
        r = c.execute("SELECT u.name, u.role FROM sessions s JOIN users u ON u.name = s.name WHERE s.token=? AND s.expires > ?", (t, time.time())).fetchone()
    return {"name": r["name"], "role": r["role"], "open": False} if r else None


def need(role: str):
    """a FastAPI dependency: the caller must hold at least this role"""
    def dep(req: Request) -> dict:
        u = who(req)
        if u is None:
            raise HTTPException(401, "Sign in first.")
        if RANK[u["role"]] < RANK[role]:
            raise HTTPException(403, f"This needs the {role} role; you are signed in as {u['role']}.")
        return u
    return dep


PUBLIC = ("/api/health", "/api/auth/", "/api/privacy")


def gate(path: str, req: Request) -> bool:
    """True when the request may go on: public paths, sign-in off, or a valid session"""
    if not path.startswith("/api/") or path.startswith(PUBLIC):
        return True
    return who(req) is not None
