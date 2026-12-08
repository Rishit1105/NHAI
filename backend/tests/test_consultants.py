from app import consultants as C


def review(who, sevs, checks=1000, rule="T-1"):
    return {"package": {"documents": []}, "extracted": {"gad_drawings": {"sheets": [{"fields": {"consultant": {"value": who}}}]}}, "summary": {"checks": checks},
            "observations": [{"id": f"{who}{i}", "severity": s, "rule_id": rule, "rule_title": "x", "area_label": "a"} for i, s in enumerate(sevs)]}


def card(rows, reviews=None, monkeypatch=None):
    return C.scorecard(reviews or {}, [(f"zz{i}", f"road {i}", r) for i, r in enumerate(rows)])


def test_fewest_points_first():
    d = card([review("B", ["Critical"]), review("A", ["Minor"])])["consultants"]
    assert [x["consultant"] for x in d] == ["A", "B"] and d[0]["lost"] == 1 and d[1]["lost"] == 10 and d[0]["rank"] == 1


def test_length_does_not_count_against():
    d = card([review("A", ["Major"] * 2, 2000), review("B", ["Major"], 1000)])["consultants"]
    assert d[0]["lost"] == d[1]["lost"]


def test_two_dprs_of_one_consultant_are_one_row():
    d = card([review("A", ["Major"]), review("A", ["Minor"])])["consultants"]
    assert len(d) == 1 and d[0]["findings"] == 2 and len(d[0]["dprs"]) == 2


def test_rejected_findings_do_not_count_and_regrading_does():
    r = {"A0": {"status": "rejected"}, "A1": {"status": "accepted", "severity": "Advisory"}}
    d = card([review("A", ["Critical", "Major"])], r)["consultants"][0]
    assert d["findings"] == 1 and d["lost"] == 0.2


def test_common_findings():
    assert card([review("A", ["Minor"]), review("B", ["Minor"])])["common"][0]["consultants"] == 2
