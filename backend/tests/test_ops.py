import tarfile

import pytest

from app import db, ops


@pytest.fixture
def env(tmp_path, monkeypatch):
    data = tmp_path / "data"
    (data / "uploads" / "abc").mkdir(parents=True)
    (data / "uploads" / "abc" / "review.json").write_text('{"x": 1}')
    (data / "rulepacks").mkdir()
    (data / "rulepacks" / "p.yaml").write_text("rules: []")
    monkeypatch.setattr(db, "DB_PATH", data / "pramaan.db")
    db.init()
    db.log("decision", {"n": 1}, "officer")
    return data


def test_backup_then_restore(env, tmp_path):
    b = ops.backup(tmp_path / "bk", data=env)
    assert b["files"] == 3 and b["audit"]["ok"]
    assert ops.check(tmp_path / "bk" / b["file"].split("/")[-1])["ok"]
    (env / "uploads" / "abc" / "review.json").write_text("lost")          # damage after the backup
    db.log("later", {}, "officer")
    r = ops.restore(tmp_path / "bk" / b["file"].split("/")[-1], data=env)
    assert r["audit_ok"] and (env / "uploads" / "abc" / "review.json").read_text() == '{"x": 1}'
    assert (env / r["previous_state"].split("/")[-1] / "uploads" / "abc" / "review.json").read_text() == "lost"   # nothing thrown away


def test_damaged_archive_refused(env, tmp_path):
    b = ops.backup(tmp_path / "bk", data=env)
    src = tmp_path / "bk" / b["file"].split("/")[-1]
    bad = tmp_path / "bad.tar.gz"
    with tarfile.open(src) as t, tarfile.open(bad, "w:gz") as o:
        for m in t.getmembers():
            f = t.extractfile(m) if m.isfile() else None
            if m.name == "rulepacks/p.yaml":
                import io
                data = b"rules: [tampered]"; m.size = len(data); f = io.BytesIO(data)
            o.addfile(m, f)
    assert not ops.check(bad)["ok"]
    with pytest.raises(ValueError):
        ops.restore(bad, data=env)
    assert (env / "rulepacks" / "p.yaml").read_text() == "rules: []"


def test_metrics(env):
    m = ops.metrics({"a": {"status": "done"}}, {}, [], 55)
    assert "pramaan_up 1" in m and 'pramaan_jobs{state="done"} 1' in m and "pramaan_audit_chain_ok 1" in m
