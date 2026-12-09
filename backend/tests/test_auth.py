import secrets

import pytest
from fastapi.testclient import TestClient

from app import auth, db


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init()
    auth.init()
    from app.main import app
    yield TestClient(app)


def pw():
    return secrets.token_urlsafe(16)


def test_open_until_the_first_user(client):
    me = client.get("/api/auth/me").json()
    assert me["enabled"] is False and me["user"]["role"] == "admin"
    assert client.get("/api/codes").status_code == 200


def test_roles_are_enforced(client):
    p_off, p_adm = pw(), pw()
    auth.add_user("Asha", "officer", p_off)
    auth.add_user("Ravi", "admin", p_adm)
    assert client.get("/api/codes").status_code == 401
    assert client.get("/api/health").status_code == 200
    assert client.post("/api/auth/login", json={"name": "Asha", "password": "wrong-password"}).status_code == 401
    assert client.post("/api/auth/login", json={"name": "Asha", "password": p_off}).status_code == 200
    assert client.get("/api/codes").status_code == 200
    assert client.post("/api/workload/sla", json={"days": 30}).status_code == 403
    r = client.post("/api/review/x-test", json={"status": "accepted", "officer": "Somebody else"})
    assert r.status_code == 200 and r.json()["officer"] == "Asha"
    client.post("/api/auth/logout")
    assert client.get("/api/codes").status_code == 401


def test_bad_users_are_refused(client):
    with pytest.raises(ValueError):
        auth.add_user("A", "officer", pw())
    with pytest.raises(ValueError):
        auth.add_user("Asha", "boss", pw())
    with pytest.raises(ValueError):
        auth.add_user("Asha", "officer", "short")
