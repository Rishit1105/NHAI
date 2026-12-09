import pytest
from fastapi.testclient import TestClient

from app import circulars, db
from app.rules import packs


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    monkeypatch.setattr(circulars, "DIR", tmp_path / "c")
    monkeypatch.setattr(packs, "DIR", tmp_path / "packs")
    db.init()
    from app.main import app
    yield TestClient(app)


def test_record_and_apply(client):
    text = packs.default_yaml().replace("name: default", "name: no-cost-per-km").replace("CST-11: {enabled: true}", "CST-11: {enabled: false}")
    packs.save(text)
    r = client.post("/api/circulars", data={"number": "TEST/1", "date": "2026-12-01", "subject": "Test circular", "pack": "no-cost-per-km"},
                    files={"file": ("c.pdf", b"%PDF-1.4 test", "application/pdf")})
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    assert r.json()["sha256"] and client.get(f"/api/circulars/{cid}.pdf").content.startswith(b"%PDF")
    rep = client.post(f"/api/circulars/{cid}/apply").json()
    assert rep["to_pack"] == "no-cost-per-km" and len(rep["dprs"]) >= 1
    assert all(a["rule"] == "CST-11" for d in rep["dprs"] for a in d["removed"]) and rep["added"] == 0
    assert packs.active_name() == "no-cost-per-km"
    assert db.verify()["ok"]
    packs.activate("default")


def test_bad_input(client):
    assert client.post("/api/circulars", data={"number": "X", "date": "1 Dec", "subject": "s"}).status_code == 400
    assert client.post("/api/circulars", data={"number": "X", "date": "2026-12-01", "subject": "s", "pack": "nope"}).status_code == 400
    assert client.post("/api/circulars", data={"number": "X", "date": "2026-12-01", "subject": "s"}, files={"file": ("a.pdf", b"hello", "application/pdf")}).status_code == 400


def test_mentions(client):
    import pymupdf
    d = pymupdf.open()
    d.new_page().insert_text((50, 80), "Amendment to IRC:SP:84-2019 Clause 2.5.1 regarding median width. See also IRC:37.", fontsize=10)
    pdf = d.tobytes()
    cid = client.post("/api/circulars", data={"number": "T/2", "date": "2026-12-02", "subject": "Median"}, files={"file": ("c.pdf", pdf, "application/pdf")}).json()["id"]
    m = client.get(f"/api/circulars/{cid}/mentions").json()
    assert "IRC:SP:84" in m["codes"] and "IRC:37" in m["codes"]
    assert [c["id"] for c in m["clauses"]] == ["SP84-T2.2"]
