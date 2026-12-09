import copy

import pytest

from app.rules import packs as P
from app.rules.engine import run_rules
from app.twin.model import _review_cache

CSV = "code,item,unit,rate\n3.01,Embankment with approved borrow material,cum,330\n9.4,Thermoplastic road marking,sqm,700\n"


def test_csv_becomes_a_valid_sor():
    s = P.sor_from_csv(CSV, "Test SOR 2025")
    assert s["items"][0] == {"item": "Embankment with approved borrow material", "unit": "cum", "rate": 330.0, "code": "3.01"}
    pack = {**P.default(), "name": "with-sor", "sor": s}
    assert P.validate(pack) == []


@pytest.mark.parametrize("csv, msg", [("item,rate\nx,1\n", "unit"), ("item,unit,rate\nEarthwork fill,cum,abc\n", "not a number"), ("item,unit,rate\nEarthwork fill,bags,10\n", "unit")])
def test_bad_csv(csv, msg):
    with pytest.raises(P.PackError) as e:
        P.sor_from_csv(csv, "S")
    assert msg in str(e.value)


def test_sor_rule_runs_only_with_a_schedule():
    ex = copy.deepcopy(_review_cache("nh275")["extracted"])
    assert not [o for o in run_rules(ex)["observations"] if o["rule_id"] == "CST-14"]
    pack = {**P.default(), "name": "with-sor", "sor": P.sor_from_csv(CSV.replace("330", "100"), "Test SOR 2025")}
    got = [o for o in run_rules(ex, pack=pack)["observations"] if o["rule_id"] == "CST-14"]
    assert got and "Test SOR 2025, item 3.01" in got[0]["observation"] and "above" in got[0]["title"]
