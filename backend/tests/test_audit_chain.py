import sqlite3

import pytest

from app import db


@pytest.fixture
def fresh(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init()
    db.set_review("OBS-1", "accepted", "A")
    db.set_review("OBS-1", "rejected", "B", "not a defect")
    db.log("upload", {"files": 3})
    return tmp_path / "t.db"


def test_intact(fresh):
    v = db.verify()
    assert v["ok"] and v["rows"] == 3 and len(v["head"]) == 64 and v["sealed"] is None


@pytest.mark.parametrize("sql, row", [
    ("UPDATE audit SET officer='C' WHERE id=2", 2),
    ("UPDATE audit SET detail='{}' WHERE id=1", 1),
    ("DELETE FROM audit WHERE id=2", 3),
])
def test_tampering_found(fresh, sql, row):
    with sqlite3.connect(fresh) as c:
        c.execute(sql)
    v = db.verify()
    assert not v["ok"] and v["broken"]["id"] == row and v["head"] is None


def test_old_rows_are_sealed_once(tmp_path, monkeypatch):
    p = tmp_path / "old.db"
    with sqlite3.connect(p) as c:
        c.execute("CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, obs_id TEXT, action TEXT, officer TEXT, detail TEXT)")
        c.execute("INSERT INTO audit(ts,obs_id,action,officer,detail) VALUES(1,'X','accepted','A','{}')")
    monkeypatch.setattr(db, "DB_PATH", p)
    db.init()
    db.init()
    db.set_review("X", "rejected", "B")
    v = db.verify()
    assert v["ok"] and v["rows"] == 2 and v["sealed"]["rows"] == 1
