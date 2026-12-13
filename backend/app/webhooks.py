"""'Review complete' notices to an office system, set up by an admin. Off until one is added.

A webhook may point only at this machine or a private office-network address (RFC 1918, unique-local IPv6), checked when it
is added and again at every send, so a name that later resolves to the internet is refused. The notice carries the DPR's id,
its name and the number of findings by severity, never DPR text or findings themselves; the receiver fetches those from
PRAMAAN's own API. Each notice is signed: X-PRAMAAN-Signature is sha256=HMAC(secret, body), the secret shown once when the
webhook is added. Every send is written to the audit log.
"""
from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import secrets
import threading
import time
from urllib.parse import urlparse

from . import db

EVENTS = ("review.complete",)


def init():
    with db._lock, db._conn() as c:
        c.execute("CREATE TABLE IF NOT EXISTS webhooks (id TEXT PRIMARY KEY, url TEXT NOT NULL, secret TEXT NOT NULL, by TEXT, at REAL NOT NULL)")


def _office(host: str) -> bool:
    """every address the host resolves to is on this machine or a private network"""
    from .privacy import _getaddrinfo          # the real resolver: only resolving, nothing is sent
    try:
        addrs = {a[4][0] for a in _getaddrinfo(host, None)} if host not in ("localhost",) else {"127.0.0.1"}
    except OSError:
        return False
    ok = lambda a: (lambda ip: ip.is_loopback or (ip.is_private and not ip.is_link_local and not ip.is_unspecified))(ipaddress.ip_address(a.split("%")[0]))  # noqa: E731
    return bool(addrs) and all(ok(a) for a in addrs)


def _check(url: str) -> str:
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise ValueError("Give an http or https address.")
    if u.username or u.password:
        raise ValueError("Put no user name or password in the address.")
    if not _office(u.hostname):
        raise ValueError("A webhook may point only at this machine or an office-network (private) address.")
    return u.hostname


def active() -> list[dict]:
    init()
    with db._lock, db._conn() as c:
        return [{"id": r["id"], "url": r["url"], "by": r["by"], "at": r["at"]} for r in c.execute("SELECT * FROM webhooks ORDER BY at")]


def add(url: str, by: str) -> dict:
    init()
    _check(url)
    wid, secret = secrets.token_hex(4), secrets.token_urlsafe(24)
    with db._lock, db._conn() as c:
        c.execute("INSERT INTO webhooks VALUES (?,?,?,?,?)", (wid, url, secret, by, time.time()))
    db.log("webhook added", {"id": wid, "url": url}, by)
    return {"id": wid, "url": url, "secret": secret, "note": "Keep the secret: it is shown only now. Check X-PRAMAAN-Signature with it."}


def remove(wid: str, by: str) -> bool:
    init()
    with db._lock, db._conn() as c:
        n = c.execute("DELETE FROM webhooks WHERE id=?", (wid,)).rowcount
    if n:
        db.log("webhook removed", {"id": wid}, by)
    return bool(n)


def payload(cid: str, review: dict, job: str | None = None) -> dict:
    sev: dict = {}
    for o in review.get("observations", []):
        sev[o["severity"]] = sev.get(o["severity"], 0) + 1
    return {"event": "review.complete", "cid": cid, "job": job, "name": (review.get("package") or {}).get("name"), "findings": sum(sev.values()),
            "by_severity": sev, "observations": f"/api/export/observations.json?cid={cid}", "schema": "/api/schema/observation.v1.json",
            "at": time.strftime("%Y-%m-%dT%H:%M:%S%z")}


def send(hook: dict, body: dict) -> dict:
    from . import privacy
    import requests
    data = json.dumps(body).encode()
    with db._lock, db._conn() as c:
        secret = c.execute("SELECT secret FROM webhooks WHERE id=?", (hook["id"],)).fetchone()["secret"]
    sig = "sha256=" + hmac.new(secret.encode(), data, hashlib.sha256).hexdigest()
    try:
        host = _check(hook["url"])
        with privacy.outbound(host):
            r = requests.post(hook["url"], data=data, timeout=5, allow_redirects=False,
                              headers={"Content-Type": "application/json", "X-PRAMAAN-Event": body["event"], "X-PRAMAAN-Signature": sig})
        res = {"ok": r.ok, "status": r.status_code}
    except Exception as e:
        res = {"ok": False, "error": f"{type(e).__name__}: {str(e)[:160]}"}
    db.log("webhook sent", {"id": hook["id"], "event": body["event"], "cid": body.get("cid"), **res}, "PRAMAAN")
    return res


def fire(cid: str, review: dict, job: str | None = None):
    hooks = active()
    if not hooks:
        return
    body = payload(cid, review, job)
    threading.Thread(target=lambda: [send(h, body) for h in hooks], daemon=True).start()
