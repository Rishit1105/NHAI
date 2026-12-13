import hashlib
import hmac
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
from fastapi.testclient import TestClient

from app import db, oidc, privacy, webhooks


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init()
    from app.main import app
    return TestClient(app)


def test_refuses_internet_addresses(client):
    for url in ("https://example.com/hook", "http://8.8.8.8/x", "ftp://127.0.0.1/x", "http://u:p@127.0.0.1/x"):
        assert client.post("/api/webhooks", json={"url": url}).status_code == 400


def test_signed_notice_without_dpr_text(client):
    got = {}

    class H(BaseHTTPRequestHandler):
        def do_POST(self):
            got["body"] = self.rfile.read(int(self.headers["Content-Length"]))
            got["sig"] = self.headers["X-PRAMAAN-Signature"]
            self.send_response(204)
            self.end_headers()

        def log_message(self, *a):
            pass
    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.handle_request, daemon=True).start()
    h = client.post("/api/webhooks", json={"url": f"http://127.0.0.1:{srv.server_port}/in"}).json()
    r = client.post(f"/api/webhooks/{h['id']}/test", params={"cid": "nh275"}).json()
    assert r == {"ok": True, "status": 204}
    body = json.loads(got["body"])
    assert body["event"] == "review.complete" and body["findings"] == sum(body["by_severity"].values())
    assert set(body) == {"event", "cid", "job", "name", "findings", "by_severity", "observations", "schema", "at"}
    assert got["sig"] == "sha256=" + hmac.new(h["secret"].encode(), got["body"], hashlib.sha256).hexdigest()
    st = client.get("/api/privacy").json()
    assert not st["sealed"] and any(c["name"] == "Webhooks" for c in st["checks"])
    assert client.delete(f"/api/webhooks/{h['id']}").json()["ok"]


def test_outbound_only_for_named_hosts():
    privacy.lock()
    try:
        with pytest.raises(OSError):
            privacy._check("10.1.2.3")
        with privacy.outbound("10.1.2.3"):
            privacy._check("10.1.2.3")
    finally:
        privacy.unlock()


def test_oidc_off_and_flow(client, monkeypatch):
    assert client.get("/api/auth/oidc").json() == {"enabled": False, "issuer": None}
    assert client.get("/api/auth/oidc/login", follow_redirects=False).status_code == 404
    monkeypatch.setenv("PRAMAAN_OIDC_ISSUER", "https://idp.office.test/realms/nhai")
    monkeypatch.setenv("PRAMAAN_OIDC_CLIENT_ID", "pramaan")
    base = "https://idp.office.test/realms/nhai"
    calls = []

    def fake(method, url, **k):
        calls.append((method, url))
        if url.endswith("openid-configuration"):
            return {"authorization_endpoint": base + "/auth", "token_endpoint": base + "/token", "userinfo_endpoint": base + "/userinfo"}
        if url.endswith("/token"):
            assert k["data"]["code"] == "abc" and len(k["data"]["code_verifier"]) > 40
            return {"access_token": "t"}
        return {"preferred_username": "officer.rao", "pramaan_role": "officer"}
    monkeypatch.setattr(oidc, "_http", fake)
    oidc._DISC.clear()
    loc = client.get("/api/auth/oidc/login", follow_redirects=False).headers["location"]
    assert loc.startswith(base + "/auth?") and "code_challenge_method=S256" in loc
    state = loc.split("state=")[1].split("&")[0]
    r = client.get("/api/auth/oidc/callback", params={"code": "abc", "state": state}, follow_redirects=False)
    assert r.status_code == 302 and "pramaan_session" in r.headers["set-cookie"]
    me = client.get("/api/auth/me").json()
    assert me["user"]["name"] == "officer.rao" and me["user"]["role"] == "officer"
    assert client.get("/api/auth/oidc/callback", params={"code": "abc", "state": state}).status_code == 400   # a state is used once
    assert any(c["name"] == "Single sign-on" for c in client.get("/api/privacy").json()["checks"])
