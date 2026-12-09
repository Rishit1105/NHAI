import copy

from app.rules.engine import run_rules
from app.twin.model import _review_cache


def _sub(ex):
    for b in ex["cost_estimate"]["boq"]:
        for i in b["items"]:
            if "subgrade" in (i["desc"] or "").lower() and i["unit_std"] == "cum":
                yield i


def test_short_subgrade_is_found():
    ex = copy.deepcopy(_review_cache("nh275")["extracted"])
    assert not [o for o in run_rules(ex)["observations"] if o["title"].startswith("Subgrade")]
    for i in _sub(ex):
        i["qty"] *= 0.5
        i["amount"] = i["qty"] * (i["rate"] or 0)
    got = [o for o in run_rules(ex)["observations"] if o["title"].startswith("Subgrade")]
    assert got and "short" in got[0]["observation"]
