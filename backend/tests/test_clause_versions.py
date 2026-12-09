import pytest
from fastapi.testclient import TestClient

from app import clause_versions as cv, db
from app.rules.codes import CODES, cite


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init()
    cv.reset_cache()
    from app.main import app
    yield TestClient(app)
    cv.reset_cache()


def test_versions_are_kept_cited_and_audited(client):
    cid = "SP84-T2.1"
    assert cite(cid)["version"] == 1
    r = client.post(f"/api/codes/{cid}/versions", json={"record": {"title": "Design speed (test wording)", "verified_from": "test source p.1"}, "note": "Test of a later wording"})
    assert r.status_code == 200, r.text
    assert r.json()["version"] == 2 and cite(cid)["title"] == "Design speed (test wording)" and cite(cid)["version"] == 2
    assert CODES[cid]["title"] == "Design speed"                     # the built-in record is not touched
    h = client.get(f"/api/codes/{cid}/history").json()
    assert [x["version"] for x in h] == [1, 2] and h[0]["note"] == "Built in"
    assert client.post(f"/api/codes/{cid}/revert/1").json()["version"] == 3 and cite(cid)["title"] == "Design speed"
    assert db.verify()["ok"]


def test_refusals(client):
    cid = "SP84-T2.1"
    assert client.post(f"/api/codes/{cid}/versions", json={"record": {"title": "x"}, "note": "short"}).status_code == 400
    assert client.post(f"/api/codes/{cid}/versions", json={"record": {"values": {"plain_min": 70}}, "note": "change a limit please"}).status_code == 400
    assert client.post(f"/api/codes/{cid}/versions", json={"record": {"verified_from": ""}, "note": "remove the source"}).status_code == 400
    assert client.post(f"/api/codes/{cid}/versions", json={"record": {}, "note": "nothing changed here"}).status_code == 400
    assert client.post("/api/codes/NOPE/versions", json={"record": {"title": "x"}, "note": "no such clause"}).status_code == 404
