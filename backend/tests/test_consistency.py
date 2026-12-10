"""Cross-document consistency matrix and rule CON-08."""
import copy

import pytest
from fastapi.testclient import TestClient

from app import consistency, db
from app.main import app
from app.rules.engine import run_rules
from app.twin import model

db.init()
client = TestClient(app)


@pytest.fixture(scope="module")
def extracted():
    return model._review_cache("nh44")["extracted"]


def row(m, key):
    return next(r for r in m["rows"] if r["key"] == key)


def test_clean_dpr_agrees_on_every_compared_row(extracted):
    m = consistency.build_matrix(extracted)
    assert m["summary"]["conflicts"] == 0
    assert m["summary"]["compared"] >= 15
    # every value carries a pointer back to its source
    for r in m["rows"]:
        for cell in r["cells"].values():
            assert cell["ev"] and cell["ev"][0]["doc"]


def test_blank_cell_is_never_filled(extracted):
    d = copy.deepcopy(extracted)
    del d["dpr_main"]["key_features"]["design_speed"]
    r = row(consistency.build_matrix(d), "design_speed")
    assert "dpr_main" not in r["cells"]


def test_design_speed_conflict_is_flagged_with_the_odd_document(extracted):
    d = copy.deepcopy(extracted)
    d["dpr_main"]["key_features"]["design_speed"]["value"] = 80.0
    r = row(consistency.build_matrix(d), "design_speed")
    assert r["status"] == "conflict" and r["odd"] == ["dpr_main"]


def test_two_documents_disagreeing_marks_both(extracted):
    d = copy.deepcopy(extracted)
    d["dpr_main"]["key_features"]["box_culverts"]["value"] += 3
    r = row(consistency.build_matrix(d), "box_culverts")
    assert r["status"] == "conflict" and set(r["odd"]) == {"dpr_main", "schedule_b"}


def test_floor_rows_flag_only_values_below_schedule_b(extracted):
    d = copy.deepcopy(extracted)
    floor = d["schedule_b"]["pavement_min"]["flexible"]["DBM"]["value"]
    d["dpr_main"]["pavement_flexible"]["DBM"]["mcw"] = floor + 20     # thicker than the minimum is fine
    assert row(consistency.build_matrix(d), "crust_dbm")["status"] == "agree"
    d["dpr_main"]["pavement_flexible"]["DBM"]["mcw"] = floor - 20
    assert row(consistency.build_matrix(d), "crust_dbm")["status"] == "conflict"


def test_con08_raises_only_uncovered_conflicts(extracted):
    d = copy.deepcopy(extracted)
    d["dpr_main"]["key_features"]["design_speed"]["value"] = 80.0
    d["dpr_main"]["key_features"]["box_culverts"]["value"] += 3     # CON-01 owns this one
    obs = [o for o in run_rules({**d, "gazetteer": set()})["observations"] if o["rule_id"] == "CON-08"]
    assert len(obs) == 1
    o = obs[0]
    assert "Design speed" in o["title"] and o["status"] == "pending_review" and o["machine_generated"]
    assert {e["doc"] for e in o["evidence"]} >= {"dpr_main", "schedule_b"}


def test_api_links_conflicts_to_their_observations():
    m = client.get("/api/consistency?cid=nh66").json()
    assert m["synthetic"] and m["summary"]["conflicts"] >= 1
    conflicts = [r for r in m["rows"] if r["status"] == "conflict"]
    assert any(r["obs"] for r in conflicts)
    assert client.get("/api/consistency?cid=nope").status_code == 404
