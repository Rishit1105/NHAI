"""Coverage: each status must reflect what really happened to a page."""
import pymupdf
import pytest
from fastapi.testclient import TestClient

from app import coverage, dprgen
from app.coverage import Tracked, page_lines, page_view, track
from app.main import app
from app.pipeline import discover, run_review
from app.rules.engine import run_rules
from app.twin.model import _review_cache

client = TestClient(app)


@pytest.fixture(scope="module")
def review():
    return _review_cache("nh16")


def test_tracking_marks_values_read_but_not_their_evidence():
    d = track({"a": {"value": 1, "ev": {"file": "x"}}, "b": [{"value": 2, "ev": {}}]})
    d["a"]["ev"]
    assert not d["a"].touched
    d["a"]["value"]
    assert d["a"].touched and not d["b"][0].touched
    assert not isinstance(d["a"]["ev"], Tracked)      # evidence stays plain


def test_tracking_does_not_change_the_findings(review):
    plain = {**review["extracted"], "gazetteer": set()}
    ids = lambda r: sorted((o["rule_id"], o["title"]) for o in r["observations"])      # noqa: E731
    assert ids(run_rules(plain)) == ids(run_rules({**track(review["extracted"]), "gazetteer": set()}))


def test_every_page_and_sheet_is_accounted_for(review):
    for d in review["coverage"]["docs"]:
        if d["ext"] == "pdf":
            assert [t["key"] for t in d["tiles"]] == list(range(1, pymupdf.open(dprgen.OUT / "nh16" / d["file"]).page_count + 1))
        for t in d["tiles"]:
            assert t["units"] == t["finding"] + t["checked"] + t["extracted"] + t["read"]
    assert len(review["coverage"]["docs"]) == len(review["package"]["documents"])


def test_a_finding_shows_on_every_page_it_cites(review):
    tiles = {(d["file"], t["key"]): t["status"] for d in review["coverage"]["docs"] for t in d["tiles"]}
    for o in review["observations"]:
        for e in o["evidence"]:
            if e.get("boxes"):
                assert tiles[(e["file"], e["page"])] == "finding"


def test_a_page_no_rule_uses_is_not_called_checked(review):
    doc = next(d for d in review["coverage"]["docs"] if d["role"] == "traffic_report")
    assert doc["checked"] == doc["finding"] == 0


def test_lines_and_watermarks():
    page = pymupdf.open().new_page()
    page.insert_text((50, 50), "alpha 1")
    page.insert_text((50, 100), "beta 2")
    page.insert_text((50, 150), "gamma 3")
    page.insert_text((70, 560), "DRAFT", fontsize=96, morph=(pymupdf.Point(70, 560), pymupdf.Matrix(-35)))
    mark = lambda **k: {"boxes": [], "search": None, "status": "checked", "text": "", "table": "", **k}      # noqa: E731
    lines, lost = page_lines(page, [mark(boxes=[[48, 38, 100, 54]]), mark(search="beta", status="extracted"), mark(search="nowhere")])
    assert [(x["text"], x["status"]) for x in lines] == [("alpha 1", "checked"), ("beta 2", "extracted"), ("gamma 3", "read")]
    assert [m["search"] for m in lost] == ["nowhere"]


def test_files_that_cannot_be_read_are_listed(tmp_path):
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 50), "anything")
    doc.save(tmp_path / "Schedule C.pdf")
    (tmp_path / "Schedule B.pdf").write_bytes(b"<html>not a pdf</html>")
    c = run_review(tmp_path, files=discover(tmp_path), cid="up-0000000000", name="x")["coverage"]
    got = {d["file"]: d["tiles"][0]["status"] for d in c["docs"]}
    assert got == {"Schedule C.pdf": "unread", "Schedule B.pdf": "failed"}
    assert {q["kind"] for q in c["queue"]} == {"unread", "failed"}


def test_unsure_readings_go_to_the_queue(review):
    import copy
    data = copy.deepcopy(review["extracted"])
    s = next(s for s in data["gad_drawings"]["sheets"] if s["fields"])
    k = next(iter(s["fields"]))
    s["fields"][k]["conf"] = 0.5
    c = coverage.build(discover(dprgen.OUT / "nh16"), data, track(data), [])
    assert [(q["kind"], q["conf"], q["page"]) for q in c["queue"] if q["kind"] == "low"] == [("low", 0.5, s["page"])]


def test_api(review):
    r = client.get("/api/coverage?cid=nh16").json()
    assert r["docs"] and "marks" not in r
    f = next(d["file"] for d in r["docs"] if d["role"] == "schedule_b")
    v = client.get("/api/coverage/page", params={"cid": "nh16", "file": f, "page": 1}).json()
    assert v["lines"] == page_view(review, dprgen.OUT / "nh16" / f, f, 1)["lines"]
    for page in (0, 999):
        assert client.get("/api/coverage/page", params={"cid": "nh16", "file": f, "page": page}).status_code == 404
    assert client.get("/api/coverage/page", params={"cid": "nh16", "file": "../../pramaan.db", "page": 1}).status_code == 404
