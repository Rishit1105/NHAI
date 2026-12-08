"""The safety screen finds planted hazards, stays quiet on a clean road, and agrees with the code tables."""
import copy
import csv
import io
import math

import pytest

from app import safety as S
from app.rules.codes import CODES


def line(a, b):
    return {"type": "Line", "radius": None, "e": None, "start": a, "end": b, "speed": 100.0, "ev": None}


def bend(a, b, r=2000.0, e=5.0):
    return {"type": "Spiral-Curve-Spiral", "radius": r, "e": e, "start": a, "end": b, "speed": 100.0, "ev": {"file": "c.xlsx", "sheet": "HCR", "cell": "A2"}}


def pvi(at, curve=None, K=None, A=None, g=0.01):
    return {"pvi": at, "curve": curve, "K": K, "A": A, "speed": 100.0, "g_out": g, "ev": None}


CLEAN = {
    "curve_report": {"terrain": "Plain / Rolling", "hcr": [line(0, 4000), bend(4000, 4500), line(4500, 10000)], "vcr": [pvi(0), pvi(5000, "Crest", 300, 0.02), pvi(10000)]},
    "schedule_a": {"junctions": [{"ch": 2000.0}], "land_use": [{"from": 0, "to": 3000, "text": "Agricultural"}, {"from": 3000, "to": 6000, "text": "Built-up"}, {"from": 6000, "to": 10000, "text": "Barren"}]},
    "schedule_b": {"extent": {"from": 0.0, "to": 10000.0}, "design_speed": {"value": 100.0}, "median_width": {"value": 5.0},
                   "vup": [{"ch": 2000.0}, {"ch": 8000.0}], "pup": [{"ch": 4000.0}, {"ch": 5500.0}], "service_roads": [{"from": 3000, "to": 6000}]},
}


def road(**change):
    d = copy.deepcopy(CLEAN)
    for k, v in change.items():
        doc, key = k.split("__")
        d[doc][key] = v
    return d


def kinds(d):
    return [(i["check"], i["level"]) for i in S.audit(d)["issues"]]


def test_clean_road_has_no_issues():
    d = S.audit(CLEAN)
    assert d["issues"] == [] and len(d["km"]) == 10 and all(k["score"] == 5 for k in d["km"])


@pytest.mark.parametrize("v", ["80", "100"])
def test_sight_formulas_agree_with_the_k_values(v):
    """a crest at the code's K shows the code's distance, to within its rounding"""
    k, s = CODES["SP23"]["values"][v], CODES["SP84-T2.7"]["values"][v]
    assert S.crest_sight(k["ssd"], 0.08) == pytest.approx(s["ssd"], rel=0.01)
    assert S.crest_sight(k["isd"], 0.08, 9.6) == pytest.approx(s["isd"], rel=0.01)
    assert S.valley_sight(k["hsd"], 0.08) == pytest.approx(s["ssd"], rel=0.01)


def test_flat_dip_never_cuts_the_beam():
    assert S.valley_sight(60, 0.004) == math.inf


def test_stopping_distance_reads_either_kind_of_key():
    assert S.stopping(120, {120: {"ssd": 136}}) == S.stopping(120, {"120": {"ssd": 136}}) == pytest.approx(244.6, abs=0.1)


@pytest.mark.parametrize("change, want", [
    ({"curve_report__hcr": [line(0, 4000), bend(4000, 4500, 260, 7), line(4500, 10000)], "schedule_b__median_width": {"value": 40.0}}, ("speed", "Medium")),
    ({"curve_report__vcr": [pvi(0), pvi(5000, "Crest", 40, 0.05), pvi(10000)]}, ("crest", "High")),
    ({"curve_report__vcr": [pvi(0), pvi(5000, "Crest", 100, 0.05), pvi(10000)]}, ("crest", "Low")),
    ({"curve_report__vcr": [pvi(0), pvi(5000, "Sag", 20, 0.06), pvi(10000)]}, ("valley", "Medium")),
    ({"curve_report__vcr": [pvi(0, g=0.04), pvi(5000), pvi(10000)]}, ("grade", "Medium")),
    ({"curve_report__hcr": [line(0, 4000), bend(4000, 4500, 800, 5), line(4500, 10000)]}, ("bend", "Low")),
    ({"schedule_b__median_width": {"value": 4.5}}, ("median", "Medium")),
    ({"schedule_a__junctions": [{"ch": 3000.0}]}, ("junction", "High")),
    ({"schedule_b__pup": []}, ("crossing", "Medium")),
    ({"schedule_b__service_roads": []}, ("service", "Medium")),
])
def test_each_hazard_is_found_alone(change, want):
    assert kinds(road(**change)) == [want]


def test_sharp_bend_behind_a_crest():
    d = road(curve_report__hcr=[line(0, 4900), bend(4900, 5300, 260, 7), line(5300, 10000)], curve_report__vcr=[pvi(0), pvi(5000, "Crest", 40, 0.05), pvi(10000)])
    assert ("hidden", "High") in kinds(d)


def test_kilometre_score_falls_only_where_the_hazard_is():
    d = S.audit(road(curve_report__vcr=[pvi(0), pvi(5500, "Crest", 40, 0.05), pvi(10000)]))
    assert [k["score"] for k in d["km"]] == [5, 5, 5, 5, 5, 3, 5, 5, 5, 5]


def test_missing_documents_are_not_reported_as_passed():
    d = S.audit({"schedule_b": CLEAN["schedule_b"]})
    assert {c["key"]: c["checked"] for c in d["checks"]}["speed"] is None
    assert S.audit({}) is None


def test_sheet_leaves_room_for_the_answers():
    rows = list(csv.reader(io.StringIO(S.to_csv(S.audit(road(schedule_a__junctions=[{"ch": 3000.0}]))).lstrip("﻿"))))
    assert rows[0][-2:] == ["Designer's response", "Auditor's decision"] and rows[1][-2:] == ["", ""] and len(rows) == 2
