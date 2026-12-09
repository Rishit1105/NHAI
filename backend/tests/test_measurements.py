import copy

from app.rules.engine import run_rules
from app.twin.model import _review_cache


def mb(ex):
    return ex["cost_estimate"]["measurements"][0]["items"]


def titles(ex):
    return [o["title"] for o in run_rules(ex)["observations"]]


def test_measurement_sheet_is_read():
    ex = _review_cache("nh275")["extracted"]
    assert ex["cost_estimate"]["measurements"][0]["sheet"] == "MB Earthwork" and len(mb(ex)) >= 20


def test_wrong_section_volume_is_found():
    ex = copy.deepcopy(_review_cache("nh275")["extracted"])
    assert not [t for t in titles(ex) if "area × length" in t]
    it = next(i for i in mb(ex) if i["volume"] is not None)
    it["volume"] = it["area"] * it["length"] * 1.5
    assert [t for t in titles(ex) if "area × length" in t]


def test_measured_more_than_billed_is_found():
    ex = copy.deepcopy(_review_cache("nh275")["extracted"])
    for i in mb(ex):
        if i["volume"] is not None:
            i["area"] *= 1e4
            i["volume"] = i["area"] * i["length"]
    assert [t for t in titles(ex) if t.startswith("Measured embankment")]
