import copy

from app import revisions as R


def ev(doc, table, row):
    return {"doc": doc, "doc_title": doc, "file": f"{doc}.pdf", "page": 1, "table": table, "row_text": row}


def finding(i, rule, title, e, ch=None, area="technical", **k):
    return {"id": i, "rule_id": rule, "title": title, "observation": title, "action": "Fix it", "severity": "Major", "area": area,
            "ch_from": ch, "ch_to": ch, "evidence": e, "extracted": None, "expected": None, **k}


DBM = ev("dpr_main", "Crust", "DBM | 80 mm")
MIN = ev("schedule_b", "Minimum crust", "DBM | 100")
VUP = ev("schedule_b", "Underpasses", "15 | 58+720 | 5.0")


def review(obs, dbm=DBM, low=MIN, vup=VUP):
    return {"extracted": {"dpr_main": {"dbm": {"ev": dbm}}, "schedule_b": {"min": {"ev": low}, "vup": [{"ev": vup}] if vup else []}}, "observations": obs,
            "rules": [{"id": r, "checks": 3, "error": None} for r in ("TEC-10", "TEC-07")],
            "package": {"documents": [{"role": r, "entities": {"a": 1}} for r in ("dpr_main", "schedule_b")]}}


OLD = review([finding("a", "TEC-10", "DBM 80 mm in DPR < 100 mm", [DBM, MIN]), finding("b", "TEC-07", "VUP at 58+720 too low", [VUP], 58720.0)])


def status(new, reviews={}):
    return {x["id"]: x["status"] for x in R.diff(OLD, new, reviews)["items"]}


def test_a_corrected_entry_is_fixed():
    new = review([], dbm={**DBM, "row_text": "DBM | 100 mm"}, vup={**VUP, "row_text": "16 | 58+720 | 5.5"})
    assert status(new) == {"a": "fixed", "b": "fixed"}


def test_lowering_the_requirement_is_not_a_fix():
    d = R.diff(OLD, review([], low={**MIN, "row_text": "DBM | 80"}, vup={**VUP, "row_text": "15 | 58+720 | 5.5"}), {})
    assert [x["status"] for x in d["items"]] == ["moved", "fixed"]
    assert "DBM | 100 became DBM | 80" in d["items"][0]["why"]


def test_a_deleted_entry_is_not_a_fix():
    assert status(review([], dbm={**DBM, "row_text": "DBM | 100 mm"}, vup=None))["b"] == "gone"


def test_a_missing_document_is_not_a_fix():
    new = review([])
    new["package"]["documents"].pop()
    assert status(new) == {"a": "unchecked", "b": "unchecked"}


def test_a_rule_that_failed_to_run_is_not_a_fix():
    new = review([], dbm={**DBM, "row_text": "DBM | 100 mm"})
    new["rules"][0]["error"] = "boom"
    assert status(new)["a"] == "unchecked"


def test_open_changed_and_new():
    o = copy.deepcopy(OLD["observations"])
    o[0].update(id="x", title="DBM 90 mm in DPR < 100 mm")
    o[1].update(id="y")
    far = finding("z", "TEC-07", "VUP at 60+000 too low", [VUP], 60000.0)
    assert status(review([*o, far])) == {"a": "changed", "b": "open", "z": "new"}


def test_bc_and_dbm_are_different_findings():
    bc = finding("x", "TEC-10", "BC 80 mm in DPR < 100 mm", [DBM])
    assert not R._score(OLD["observations"][0], bc)


def test_a_finding_the_officer_rejected_is_not_counted():
    d = R.diff(OLD, review([]), {"a": {"status": "rejected"}})
    assert d["items"][0]["status"] == "withdrawn" and d["asked"] == 1


def test_unasked_changes_are_listed():
    old = review([])
    d = R.diff(old, review([], vup={**VUP, "row_text": "15 | 58+720 | 4.0"}), {})
    assert [(c["before"], c["after"]) for c in d["changes"]] == [("58+720 | 5.0", "58+720 | 4.0")]
    assert not R.diff(OLD, review([], vup={**VUP, "row_text": "15 | 58+720 | 5.5"}), {})["changes"]


def test_a_version_against_itself_changes_nothing():
    d = R.diff(OLD, copy.deepcopy(OLD), {})
    assert not d["changes"] and {x["status"] for x in d["items"]} == {"open"}


def test_csv_cannot_run_formulas():
    d = R.diff(OLD, review([]), {})
    d["items"][0]["title"] = "=HYPERLINK(1)"
    assert "'=HYPERLINK" in R.to_csv(d)


def test_correcting_the_second_row_a_finding_names_is_a_fix():
    a, b = ev("curve_report", "HCR", "39 | IP-25 | 900"), ev("curve_report", "HCR", "40 | IP-26 | 500")

    def make(obs, row):
        r = review(obs)
        r["extracted"]["curve_report"] = {"hcr": [{"ev": a}, {"ev": row}]}
        r["package"]["documents"].append({"role": "curve_report", "entities": {"hcr": 2}})
        return r
    d = R.diff(make([finding("c", "TEC-07", "Short transition at 23+200", [a, b], 23200.0)], b), make([], {**b, "row_text": "40 | IP-26 | 900"}), {})
    assert d["items"][0]["status"] == "fixed" and d["items"][0]["after"]["row_text"].endswith("900")


def test_two_different_roads_are_flagged():
    a, b = review([]), review([])
    a["extracted"]["alignment_kml"] = {"points": [{"lat": 12.9, "lon": 77.4}, {"lat": 12.3, "lon": 76.6}]}
    b["extracted"]["alignment_kml"] = {"points": [{"lat": 29.3, "lon": 76.9}, {"lat": 29.7, "lon": 77.0}]}
    assert R.diff(a, b, {})["unrelated"] and not R.diff(a, a, {})["unrelated"]
