"""Reading drawings and checking them against the schedules."""
import copy
import json
from functools import lru_cache

import pymupdf
import pytest

from app import dprgen
from app.drawings import ocr, read_drawings
from app.drawings.reader import _index_rows, _title_block, page_type
from app.pipeline import classify, run_review
from app.rules.drawings import rev
from app.rules.engine import run_rules


@lru_cache
def review(cid):
    if not dprgen.is_current(cid):
        dprgen.generate(cid)
    folder = dprgen.OUT / cid
    return run_review(folder, cid=cid), json.loads((folder / "drawings_key.json").read_text("utf-8"))


def drg(observations):
    return [o for o in observations if o["rule_id"].startswith("DRG")]


def found(rid, data):
    res = run_rules(data)
    assert not [r for r in res["rules"] if r["error"]]
    return [o for o in res["observations"] if o["rule_id"] == rid]


@pytest.fixture
def data():
    """the error-free drawings package, safe to change"""
    return copy.deepcopy({**review("nh44")[0]["extracted"], "gazetteer": set()})


def gad(data, kind="flyover"):
    return next(s for s in data["gad_drawings"]["sheets"] if s["kind"] == kind)


@pytest.mark.parametrize("cid", ["nh44", "nh48", "ne3", "nh16"])
def test_finds_the_seeded_errors_and_nothing_else(cid):
    if not ocr.available():
        pytest.skip("one sheet per package is a scan")
    r, key = review(cid)
    assert sorted(o["rule_id"] for o in drg(r["observations"])) == sorted(k["rule"] for k in key["defects"])


def test_every_finding_points_at_the_drawing_or_schedule():
    for o in drg(review("nh48")[0]["observations"]):
        assert o["evidence"] and all(e["page"] and e["boxes"] for e in o["evidence"])


@pytest.mark.parametrize("rid,change", [
    ("DRG-01", lambda d: gad(d)["fields"]["spans"].update(value=[[3, 30.0]])),
    ("DRG-02", lambda d: gad(d).update(ch=gad(d)["ch"] + 40)),
    ("DRG-03", lambda d: d["gad_drawings"]["sheets"].remove(gad(d))),
    ("DRG-04", lambda d: gad(d).update(ch=gad(d)["ch"] + 5000)),
    ("DRG-05", lambda d: gad(d)["fields"]["revision"].update(value="R9")),
    ("DRG-06", lambda d: gad(d)["fields"]["overall"].update(value=1.0)),
    ("DRG-08", lambda d: gad(d, "vup")["fields"]["clearance"].update(value=4.0)),
    ("DRG-09", lambda d: gad(d).update(status="unread")),
])
def test_rule_fires_only_on_the_error(data, rid, change):
    assert not found(rid, data)
    change(data)
    assert found(rid, data)


def test_tcs_width_rule(data):
    s = next(s for s in data["tcs_drawings"]["sheets"] if s["setting"] == "open")
    s["fields"]["paved_width"]["value"] += 1
    assert found("DRG-07", data)


def test_a_value_that_was_not_read_is_not_a_finding(data):
    for s in data["gad_drawings"]["sheets"]:
        for k in ("spans", "overall", "chain", "clearance", "revision"):
            s["fields"].pop(k, None)
    assert not any(found(r, data) for r in ("DRG-01", "DRG-06", "DRG-08"))


def test_package_without_drawings_gets_one_advisory(data):
    del data["gad_drawings"], data["tcs_drawings"]
    obs = drg(run_rules(data)["observations"])
    assert [(o["rule_id"], o["severity"]) for o in obs] == [("DRG-03", "Advisory")]


def test_unreadable_sheets_soften_a_missing_drawing(data):
    data["gad_drawings"]["sheets"].remove(gad(data))
    gad(data, "vup").update(status="unread")
    assert "could not be read" in found("DRG-03", data)[0]["observation"]


def test_page_types():
    f = next((dprgen.OUT / "nh44").glob("GAD*.pdf")) if review("nh44") else None
    types = {page_type(p)["type"] for p in pymupdf.open(f)}
    assert types == {"table", "drawing", "scanned"}


def test_scanned_sheet_without_tesseract_says_so(monkeypatch):
    review("nh44")
    monkeypatch.setattr(ocr, "available", lambda: False)
    d = read_drawings(next((dprgen.OUT / "nh44").glob("GAD*.pdf")), "gad_drawings")
    assert d["ocr_note"] and [s["status"] for s in d["sheets"] if s["source"] == "ocr"] == ["unread"]


def line(text, x, y):
    return {"text": text, "bbox": [x, y, x + 5 * len(text), y + 9], "conf": 1.0}


def test_title_block_layouts():
    below = _title_block([line("DRG. NO.", 10, 10), line("AB/01", 10, 24), line("REV.", 10, 40), line("R1", 10, 54)])
    right = _title_block([line("DRG. NO.", 10, 10), line("AB/01", 90, 10), line("REV.", 10, 40), line("R1", 90, 40)])
    inline = _title_block([line("DRG. NO. : AB/01", 10, 10), line("REV. : R1", 10, 40)])
    for t in (below, right, inline):
        assert (t["drawing_no"]["value"], t["revision"]["value"]) == ("AB/01", "R1")
    empty = _title_block([line("DRG. NO.", 10, 10), line("REV.", 10, 24), line("R1", 10, 38)])
    assert "drawing_no" not in empty       # an empty cell does not borrow its neighbour's value


def test_index_rows():
    rows = _index_rows([line("DRG. NO.", 50, 10), line("TITLE", 200, 10), line("REV", 400, 10), line("AB/01", 50, 30), line("GAD AT CH 4+250", 200, 30), line("R0", 400, 30)])
    assert [(r["drawing_no"], r["ch"], r["revision"]) for r in rows] == [("AB/01", 4250.0, "R0")]


def test_revision_spellings():
    assert rev("R0") == rev("RO") == rev("Rev-0") == rev("0") != rev("R1")


@pytest.mark.parametrize("name,role", [("GAD Drawings.pdf", "gad_drawings"), ("TCS Drawings.pdf", "tcs_drawings"), ("TCS Schedule.pdf", "tcs_schedule"),
                                       ("Schedule B.pdf", "schedule_b"), ("Volume IX General Arrangement.pdf", "gad_drawings")])
def test_roles(tmp_path, name, role):
    assert classify(tmp_path / name) == role


def test_drawing_errors_are_fixed_on_paper_not_on_the_ground():
    from app import fixes
    from app.twin.model import _review_cache
    r = _review_cache("ne3")
    for o in drg(r["observations"]):
        f = fixes.propose(r, o["id"], "ne3")
        assert f["kind"] == "document" and not fixes.coverage(r)[o["id"]]


def test_score_counts_a_finding_in_the_wrong_place_as_a_miss(monkeypatch):
    from app.drawings.score import score
    from app.twin import model
    for cid in dprgen.PROFILES:
        model._review_cache(cid)
    good = score()
    assert good["caught"] == good["seeded"] > 0 and good["false_alarms"] == 0
    bad = copy.deepcopy(model._REV)
    o = next(o for o in bad["nh48"]["observations"] if o["rule_id"] == "DRG-03")
    o.update(ch_from=1.0, ch_to=1.0)
    monkeypatch.setattr(model, "_REV", bad)
    worse = score()
    assert (worse["caught"], worse["false_alarms"]) == (good["caught"] - 1, 1)
