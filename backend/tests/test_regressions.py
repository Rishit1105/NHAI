"""Faults found in the Phase 0 audit (docs/AUDIT.md), kept from coming back."""
import shutil
import time

import pytest
from fastapi.testclient import TestClient

from app import db, dprgen, evidence
from app.benchmark import run as benchmark
from app.config import UPLOADS
from app.main import app
from app.rules.engine import run_rules
from app.twin import model

db.init()
client = TestClient(app)  # no startup event: the simulator is not needed here


@pytest.fixture(scope="module")
def package():
    model._review_cache("nh44")
    return dprgen.OUT / "nh44"


def upload(files):
    r = client.post("/api/jobs/upload", files=[("files", (f.name, f.read_bytes())) for f in files]).json()
    for _ in range(200):
        j = client.get(f"/api/jobs/{r['job']}").json()
        if j["status"] != "running":
            return r, j
        time.sleep(0.1)
    raise AssertionError("upload did not finish")


@pytest.fixture
def uploaded(package):
    r, j = upload([p for p in package.iterdir() if p.suffix in (".pdf", ".xlsx", ".kmz")])
    yield r["cid"], j
    shutil.rmtree(UPLOADS / r["job"], ignore_errors=True)
    model._REV.pop(r["cid"], None)


def test_missing_dpr_is_404_not_empty(monkeypatch):
    monkeypatch.setattr(model, "has_sample", lambda: False)
    monkeypatch.setattr(model, "_REV", {})
    assert client.get("/api/review?cid=nh753b").status_code == 404
    assert client.get("/api/extracted?cid=nh753b").status_code == 404
    assert client.get("/api/review?cid=nope").status_code == 404


def test_unknown_twin_is_404():
    assert client.get("/api/twin/nope/model").status_code == 404


def test_benchmark_works_without_the_sample(monkeypatch):
    monkeypatch.setattr(model, "has_sample", lambda: False)
    b = benchmark(n_per=1)
    assert "synthetic" in b["source"]
    assert b["overall_recall"] > 0.85
    assert all(r["trials"] for r in b["mutations"])


def test_uploaded_package_can_be_reviewed(uploaded):
    cid, job = uploaded
    assert job["status"] == "done", job["msg"]
    r = client.get(f"/api/review?cid={cid}").json()
    assert r["observations"] and not r["synthetic"]
    assert "753B" not in r["package"]["name"]
    oid = r["observations"][0]["id"]
    assert client.get(f"/api/risk/{oid}").status_code == 200
    assert client.get(f"/api/fix/{oid}").status_code == 200


def test_upload_without_documents_fails_clearly(tmp_path):
    f = tmp_path / "notes.txt"
    f.write_text("x")
    r, j = upload([f])
    shutil.rmtree(UPLOADS / r["job"], ignore_errors=True)
    assert j["status"] == "error" and "no readable" in j["msg"]


def test_corrupt_package_never_looks_clean(tmp_path):
    f = tmp_path / "Schedule B.pdf"
    f.write_text("<html>403</html>")
    r, j = upload([f])
    shutil.rmtree(UPLOADS / r["job"], ignore_errors=True)
    assert j["status"] == "error" and "no readable" in j["msg"]
    assert client.get(f"/api/review?cid={r['cid']}").status_code == 404


def test_evidence_comes_from_its_own_package(uploaded, package):
    cid, _ = uploaded
    name = next(package.glob("Schedule B*.pdf")).name
    assert evidence.find_file(name, cid).parent == UPLOADS / cid[3:]
    assert evidence.find_file(name, "nh44").parent == package
    assert evidence.find_file(name).parent == package
    assert evidence.find_file("not-in-this-package.pdf", cid) is None
    assert evidence.find_file("../../../README.md", cid) is None


def test_escalation_note_is_raised_once():
    for cid in ("ne2", "nh66"):
        obs = model._review_cache(cid)["observations"]
        assert sum("price escalation implies" in o["title"] for o in obs) == 1


def test_sch10_ignores_unrelated_stretches():
    row = lambda a, b: {"from": a, "to": b, "type": "Flexible", "ev": {}}  # noqa: E731
    d = {"schedule_b": {"reconstruction": [row(0, 28360), row(28400, 50000)], "deficiencies": [{"from": 5800, "to": 7500, "ev": {}}]}}
    assert not [o for o in run_rules(d)["observations"] if o["rule_id"] == "SCH-10"]
    d["schedule_b"]["deficiencies"] = [{"from": 28300, "to": 28400, "ev": {}}]
    assert [o for o in run_rules(d)["observations"] if o["rule_id"] == "SCH-10"]


def test_cached_review_is_dropped_when_rules_change(monkeypatch):
    model._review_cache("nh44")
    monkeypatch.setattr(model, "_REV", {})
    monkeypatch.setattr(model, "engine_version", lambda: "changed")
    saved = []
    monkeypatch.setattr(model, "save_review", lambda cid, r: (saved.append(cid), model._REV.__setitem__(cid, r)))
    model._review_cache("nh44")
    assert saved == ["nh44"]


def test_engine_alone_loads_every_rule():
    import subprocess
    import sys
    out = subprocess.run([sys.executable, "-c", "from app.rules.engine import RULES; print(len(RULES))"], capture_output=True, text=True).stdout
    assert out.strip() == "53"
