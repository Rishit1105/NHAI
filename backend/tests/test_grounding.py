from app import grounding
from app.chapters import heading


def obs(**k):
    base = {"id": "OBS-1", "rule_id": "GEO-01", "rule_title": "Curve radius", "title": "Radius 180 m at 12+340 below 250 m",
            "severity": "Major", "extracted": 180, "expected": 250, "action": "Revise the curve",
            "requirement": {"code": "IRC:73", "clause": "9.2", "text": "minimum radius"},
            "evidence": [{"doc_title": "Main report", "file": "a.pdf", "page": 4, "table": "Table 3.2", "chapter": "3 Alignment"}]}
    base.update(k)
    return base


def test_complete_finding_passes_all_seven():
    g = grounding.ground(obs())
    assert g["complete"] and g["score"] == 7 and g["missing"] == []


def test_missing_chapter_and_action_go_to_queue():
    o = obs(action="", evidence=[{"doc_title": "Main report", "file": "a.pdf", "page": 4, "table": "T"}])
    g = grounding.ground(o)
    assert not g["complete"]
    assert g["missing"] == ["Chapter or section", "Suggested action"]


def test_requirement_needs_code_and_clause():
    assert not grounding.ground(obs(requirement={"code": "IRC:73"}))["points"]["requirement"]


def test_why_gives_margin_from_own_values():
    w = grounding.why(obs())
    assert w["margin"]["difference"] == -70 and w["margin"]["percent"] == -28.0
    assert "approval" in w["meaning"]


def test_why_no_margin_when_not_numeric():
    assert grounding.why(obs(extracted="missing", expected="present"))["margin"] is None


def test_group_folds_repeats_at_chainages():
    a = obs(id="A", title="Radius 180 m at 12+340 below 250 m", ch_from=12340, ch_to=12400)
    b = obs(id="B", title="Radius 200 m at 15+100 below 250 m", ch_from=15100, ch_to=15180, severity="Critical")
    c = obs(id="C", rule_id="DRN-01", title="No side drain", ch_from=None, ch_to=None, severity="Minor")
    gs = grounding.group([a, b, c])
    assert len(gs) == 2
    g = gs[0]
    assert g["count"] == 2 and g["obs"] == ["A", "B"] and g["severity"] == "Critical"
    assert (g["ch_from"], g["ch_to"]) == (12340, 15180)
    assert gs[1]["count"] == 1 and gs[1]["title"] == "No side drain"


def test_group_ids_are_stable():
    assert grounding.group([obs()])[0]["id"] == grounding.group([obs()])[0]["id"]


def test_chapter_headings():
    assert heading("7 PAVEMENT DESIGN FOR MAIN CARRIAGEWAY")
    assert heading("2.9.1 Vehicle Overpass (VOP)")
    assert not heading("12 Nos")


def test_review_api_returns_groups_and_gate():
    from fastapi.testclient import TestClient
    from app.main import app
    r = TestClient(app).get("/api/review?cid=nh66").json()
    assert r["groups"] and sum(g["count"] for g in r["groups"]) == len(r["observations"])
    assert all("grounding" in o and "severity_why" in o for o in r["observations"])
    assert r["summary"]["issues"] == len(r["groups"])
