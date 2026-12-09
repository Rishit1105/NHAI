import pytest
from fastapi.testclient import TestClient

from app import clause_versions as cv, db


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init()
    cv.reset_cache()
    from app.main import app
    yield TestClient(app)
    cv.reset_cache()


NEW = {"code": "IRC:SP:42", "clause": "Test clause 1", "title": "A test clause", "text": "Wording copied from the code for this test only.",
       "verified_from": "Test fixture, not a real citation"}


def test_add_list_version_and_refuse(client):
    reg = {r["code"]: r for r in client.get("/api/codes/register").json()}
    assert reg["IRC:SP:84"]["clauses"] >= 10 and reg["IRC:SP:42"]["clauses"] == 0
    r = client.post("/api/codes", json=NEW)
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    assert {r["code"]: r for r in client.get("/api/codes/register").json()}["IRC:SP:42"]["clauses"] == 1
    got = next(c for c in client.get("/api/codes").json() if c["id"] == cid)
    assert got["origin"] == "officer" and got["rules"] == [] and got["version"] == 1
    assert client.post(f"/api/codes/{cid}/versions", json={"record": {"title": "A test clause, revised"}, "note": "Second edition wording"}).json()["version"] == 2
    assert client.post("/api/codes", json=NEW).status_code == 400                                   # already there
    assert client.post("/api/codes", json={**NEW, "clause": "x2", "verified_from": ""}).status_code == 400
    assert client.post("/api/codes", json={**NEW, "code": "IRC:SP:84-2019", "clause": "Cl. 2.2.1, Table 2.1"}).status_code == 400   # built in
    assert db.verify()["ok"]
