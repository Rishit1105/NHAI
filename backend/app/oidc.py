"""Single sign-on through the office's OpenID Connect identity server (for example NIC's Parichay). Off unless configured:

    PRAMAAN_OIDC_ISSUER         https://idp.example.gov.in/realms/nhai   (its /.well-known/openid-configuration is read)
    PRAMAAN_OIDC_CLIENT_ID      the client registered for PRAMAAN
    PRAMAAN_OIDC_CLIENT_SECRET  if the server gave one (otherwise PKCE alone)
    PRAMAAN_OIDC_REDIRECT       defaults to <this server>/api/auth/oidc/callback; register it with the identity server
    PRAMAAN_OIDC_ROLE_CLAIM     the claim holding viewer, officer or admin (default pramaan_role)

Authorization-code flow with PKCE. The tokens come straight from the identity server's token endpoint over TLS, and the
officer's name and role are read from its userinfo endpoint, so no token signature has to be checked here (OpenID Connect
Core 3.1.3.7). Only the configured identity server is reachable, even with PRAMAAN_OFFLINE=1. An officer signed in this way
gets a local user record with no usable password; without the role claim, a new officer is a viewer until an admin says
otherwise, and an existing officer keeps the role an admin gave. Every sign-in is in the audit log.
"""
from __future__ import annotations

import base64
import hashlib
import os
import secrets
import time
from urllib.parse import urlencode, urlparse

from . import auth, db

_STATE: dict[str, dict] = {}
_DISC: dict = {}


def cfg() -> dict:
    e = os.environ.get
    return {"issuer": (e("PRAMAAN_OIDC_ISSUER") or "").rstrip("/"), "client_id": e("PRAMAAN_OIDC_CLIENT_ID") or "",
            "secret": e("PRAMAAN_OIDC_CLIENT_SECRET") or "", "redirect": e("PRAMAAN_OIDC_REDIRECT") or "",
            "claim": e("PRAMAAN_OIDC_ROLE_CLAIM") or "pramaan_role"}


def enabled() -> bool:
    c = cfg()
    return bool(c["issuer"] and c["client_id"])


def issuer_host() -> str:
    return urlparse(cfg()["issuer"]).hostname or ""


def _http(method: str, url: str, **k):
    import requests
    from . import privacy
    host = urlparse(url).hostname
    if host != issuer_host():
        raise ValueError(f"{host} is not the configured identity server")
    with privacy.outbound(host):
        r = requests.request(method, url, timeout=10, allow_redirects=False, **k)
    r.raise_for_status()
    return r.json()


def discovery() -> dict:
    iss = cfg()["issuer"]
    if _DISC.get("iss") != iss:
        d = _http("GET", iss + "/.well-known/openid-configuration")
        for k in ("authorization_endpoint", "token_endpoint", "userinfo_endpoint"):
            if urlparse(d.get(k, "")).hostname != issuer_host():
                raise ValueError(f"the identity server's {k} is on another host")
        _DISC.clear()
        _DISC.update({"iss": iss, **d})
    return _DISC


def start(redirect: str) -> str:
    """the identity server's sign-in address, with a fresh state and PKCE challenge"""
    c, d = cfg(), discovery()
    now = time.time()
    for k in [k for k, v in _STATE.items() if v["exp"] < now]:
        _STATE.pop(k)
    state, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    _STATE[state] = {"verifier": verifier, "redirect": c["redirect"] or redirect, "exp": now + 600}
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return d["authorization_endpoint"] + "?" + urlencode({"response_type": "code", "client_id": c["client_id"], "redirect_uri": _STATE[state]["redirect"],
                                                          "scope": "openid profile email", "state": state, "code_challenge": challenge,
                                                          "code_challenge_method": "S256"})


def finish(code: str, state: str) -> str:
    """exchange the code, read who signed in, and open a PRAMAAN session; returns the session token"""
    s = _STATE.pop(state, None)
    if not s or s["exp"] < time.time():
        raise ValueError("The sign-in took too long or did not start here. Try again.")
    c, d = cfg(), discovery()
    form = {"grant_type": "authorization_code", "code": code, "redirect_uri": s["redirect"], "client_id": c["client_id"], "code_verifier": s["verifier"]}
    if c["secret"]:
        form["client_secret"] = c["secret"]
    tok = _http("POST", d["token_endpoint"], data=form)
    info = _http("GET", d["userinfo_endpoint"], headers={"Authorization": f"Bearer {tok['access_token']}"})
    name = str(info.get("preferred_username") or info.get("email") or info.get("sub") or "")[:40]
    if not auth.NAME.match(name):
        name = "sso " + hashlib.sha1(str(info.get("sub")).encode()).hexdigest()[:10]
    claim = info.get(c["claim"])
    auth._ensure()
    with db._lock, db._conn() as cn:
        have = cn.execute("SELECT role FROM users WHERE name=?", (name,)).fetchone()
        role = claim if claim in auth.ROLES else (have["role"] if have else "viewer")
        cn.execute("INSERT INTO users(name,role,salt,hash,created) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET role=excluded.role",
                   (name, role, secrets.token_hex(16), "!sso", time.time()))      # "!sso" never equals a PBKDF2 hash
        token = secrets.token_urlsafe(32)
        cn.execute("INSERT INTO sessions(token,name,expires) VALUES(?,?,?)", (token, name, time.time() + auth.TTL))
    db.log("sign-in", {"name": name, "role": role, "via": "single sign-on", "issuer": c["issuer"]}, name)
    return token
