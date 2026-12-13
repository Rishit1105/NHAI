import json
import os
import shutil
import time

import pytest
from fastapi.testclient import TestClient

from app import db, intake
from app.twin.model import package_folder


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    monkeypatch.setenv("PRAMAAN_INBOX", str(tmp_path / "inbox"))
    monkeypatch.setattr(intake, "SETTLE", 0.0)
    db.init()
    intake.init()
    from app.main import app, _review_folder
    intake._runner = _review_folder
    return TestClient(app)


def _drop(dst, cid):
    dst.mkdir(parents=True)
    for f in package_folder(cid).iterdir():
        if f.suffix.lower() in (".pdf", ".xlsx", ".kmz"):
            shutil.copy2(f, dst / f.name)
    old = time.time() - 120
    for f in dst.iterdir():
        os.utime(f, (old, old))


def test_first_submission_then_revision(client, tmp_path):
    proj = tmp_path / "inbox" / "NH-275 Bengaluru-Mysuru"
    _drop(proj / "2026-11-02 First submission", "nh275")
    (proj / "project.json").write_text(json.dumps({"name": "NH-275 Bengaluru-Mysuru", "office": "RO Bengaluru", "piu": "PIU Mysuru"}))
    taken = client.post("/api/intake/scan").json()["taken"]
    assert [t["status"] for t in taken] == ["reviewed"] and taken[0]["previous"] is None
    assert client.post("/api/intake/scan").json()["taken"] == []                    # taken once only
    _drop(proj / "2026-12-01 Revision 1", "nh275-r1")
    t2 = client.post("/api/intake/scan").json()["taken"]
    assert t2[0]["previous"] == taken[0]["cid"]
    row = next(r for r in client.get("/api/intake").json()["rows"] if r["submission"] == "2026-12-01 Revision 1")
    c = row["revision"]["counts"]
    assert row["status"] == "reviewed" and sum(c.values()) > 0 and c["fixed"] > 0 and "open" in c
    assert client.get("/api/dpr-meta").json()[t2[0]["cid"]]["office"] == "RO Bengaluru"
    assert db.verify()["ok"]


def test_half_copied_package_waits(client, tmp_path, monkeypatch):
    monkeypatch.setattr(intake, "SETTLE", 3600.0)
    sub = tmp_path / "inbox" / "P" / "S"
    sub.mkdir(parents=True)
    (sub / "a.pdf").write_bytes(b"%PDF-1.4")
    assert client.post("/api/intake/scan").json()["taken"] == []
