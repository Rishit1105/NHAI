"""PRAMAAN_OFFLINE=1: this process may only talk to this machine, except for the map-tile proxy."""
from __future__ import annotations

import ipaddress
import os
import socket
from contextlib import contextmanager
from contextvars import ContextVar

_tiles: ContextVar[bool] = ContextVar("tiles", default=False)
_hosts: ContextVar[frozenset] = ContextVar("hosts", default=frozenset())   # hosts one admin-configured call may reach
_real = {n: getattr(socket.socket, n) for n in ("connect", "connect_ex", "sendto")}
_getaddrinfo = socket.getaddrinfo


class Offline(OSError):
    pass


def wanted() -> bool:
    return os.environ.get("PRAMAAN_OFFLINE", "").lower() in ("1", "true", "yes")


def locked() -> bool:
    """read from the socket class itself, so the badge shows what is enforced and not what was asked for"""
    return all(getattr(socket.socket, n) is not f for n, f in _real.items())


def _local(host) -> bool:
    if host in (None, "", "localhost", b"localhost"):
        return True
    try:
        ip = ipaddress.ip_address(host.decode() if isinstance(host, bytes) else host)
        return ip.is_loopback or ip.is_unspecified
    except ValueError:
        return False


def _check(host):
    h = host.decode() if isinstance(host, bytes) else host
    if not _tiles.get() and not _local(host) and h not in _hosts.get():
        raise Offline("PRAMAAN_OFFLINE is on: connections off this machine are blocked")


def _guard(name):
    real = _real[name]

    def f(self, *a):
        if self.family in (socket.AF_INET, socket.AF_INET6):
            _check(a[-1][0])          # the address is the last argument of all three
        return real(self, *a)
    return f


def lock():
    for n in _real:
        setattr(socket.socket, n, _guard(n))

    def lookup(host, *a, **k):
        _check(host)                  # a name lookup alone would already leave the machine
        return _getaddrinfo(host, *a, **k)
    socket.getaddrinfo = lookup


def unlock():
    for n, f in _real.items():
        if n in socket.socket.__dict__:
            setattr(socket.socket, n, f)
    socket.getaddrinfo = _getaddrinfo


@contextmanager
def tile_request():
    t = _tiles.set(True)
    try:
        yield
    finally:
        _tiles.reset(t)


@contextmanager
def outbound(*hosts: str):
    """let one call reach the named hosts (and the addresses they resolve to), for webhooks and sign-in set by an admin"""
    allowed = set(h for h in hosts if h)
    for h in list(allowed):
        try:
            allowed |= {a[4][0] for a in _getaddrinfo(h, None)}
        except OSError:
            pass
    t = _hosts.set(frozenset(allowed))
    try:
        yield
    finally:
        _hosts.reset(t)


def status() -> dict:
    from . import chat, localllm
    checks = [{"name": "Outbound connections", "ok": locked(), "detail": "Blocked, except map tiles" if locked() else "Not blocked. Start the server with PRAMAAN_OFFLINE=1"}]
    url_ok = localllm.is_local(os.environ.get("OLLAMA_URL", localllm.DEFAULT)) and localllm.is_local(chat.OLLAMA)
    detail, models_ok = "No language model is running", url_ok
    if not url_ok:
        detail = "OLLAMA_URL points to another machine; it is not used"
    else:
        used = {chat.MODEL, chat.EMBED}
        writer = localllm.status()["model"]
        used |= {writer} if writer else set()
        try:
            r = localllm.http.get(f"{chat.OLLAMA}/api/tags", timeout=2, allow_redirects=False)
            r.raise_for_status()
            names = {m["name"].removesuffix(":latest"): m for m in r.json().get("models", [])}
            hosted = [u for u in used if u.endswith("cloud") or localllm.is_cloud(names.get(u.removesuffix(":latest"), {}))]
            models_ok = not hosted
            detail = f"{', '.join(hosted)} runs on another machine" if hosted else "Runs on this machine"
        except Exception:
            pass
    checks.append({"name": "Language model", "ok": models_ok, "detail": detail})
    from . import oidc, webhooks
    hooks = webhooks.active()
    if hooks:
        checks.append({"name": "Webhooks", "ok": False, "detail": f"On: review IDs and counts go to {len(hooks)} office address(es), never DPR text"})
    if oidc.enabled():
        checks.append({"name": "Single sign-on", "ok": False, "detail": f"On: sign-in goes to {oidc.issuer_host()}"})
    return {"offline": locked(), "sealed": all(c["ok"] for c in checks), "checks": checks}
