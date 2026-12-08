"""Reading bills of quantities and checking them."""
import copy

import openpyxl
import pytest

from app import dprgen
from app.boq_score import score, trial
from app.extract.boq import extract_boq, norm_unit
from app.rules.boq import _same_words
from app.rules.engine import run_rules
from app.twin.model import _review_cache

HEAD = ["S. No.", "Description of item", "Unit", "Qty", "Rate (Rs.)", "Amount"]


def book(rows, title="Bill No. 3", head=HEAD, before=()):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = title
    for r in [*before, head, *rows]:
        ws.append(r)
    return extract_boq(wb)


@pytest.fixture
def data():
    d = copy.deepcopy({**_review_cache("nh44")["extracted"], "gazetteer": set()})
    bc(d)["qty"] /= 0.7       # undo the one planted error
    bc(d)["amount"] = bc(d)["qty"] * bc(d)["rate"]
    b = bill(d, 3)
    b["sum"] = sum(i["amount"] for i in b["items"])
    b["total"]["value"] = d["cost_estimate"]["subestimates"]["3"]["amount"] = b["sum"]
    return d


def bill(d, n):
    return next(b for b in d["cost_estimate"]["boq"] if b["no"] == str(n))


def bc(d):
    return next(i for i in bill(d, 3)["items"] if i["desc"] == "Bituminous concrete, main carriageway")


def found(d):
    res = run_rules(d)
    assert not [r for r in res["rules"] if r["error"]]
    return {o["rule_id"] for o in res["observations"] if o["rule_id"][:3] == "CST" and o["rule_id"] > "CST-03"}


def set_item(n, k, **kw):
    return lambda d: bill(d, n)["items"][k].update(kw)


@pytest.mark.parametrize("rule,change", [
    ("CST-04", set_item(1, 0, amount=1.0)),
    ("CST-05", lambda d: bill(d, 1)["total"].update(value=1.0)),
    ("CST-05", lambda d: d["cost_estimate"]["subestimates"]["1"].update(amount=1.0)),
    ("CST-06", lambda d: bill(d, 1)["items"].append({**bill(d, 1)["items"][0], "code": "1.99"})),
    ("CST-07", lambda d: bc(d).update(qty=bc(d)["qty"] * 0.8)),
    ("CST-08", set_item(10, 1, rate=100.0)),
    ("CST-09", set_item(10, 0, unit="cum", unit_std="cum")),
    ("CST-10", set_item(9, 2, rate=20.0)),
    ("CST-11", lambda d: d["cost_estimate"]["totals"]["civil"].update(amount=1e7)),
    ("CST-12", set_item(1, 0, rate=None, amount=None)),
])
def test_rule_fires_only_on_the_error(data, rule, change):
    assert found(data) == set()
    change(data)
    assert rule in found(data)


def test_random_bills():
    """every planted error is found at its own item, and nothing is reported in a bill without one"""
    s = score(per=3)
    assert s["seeded"] > 50 and s["found"] == s["seeded"] and s["false_alarms"] == 0


def test_trial_can_miss():
    """the score is able to fail: with the rules' input emptied, nothing is found"""
    from app.rules import boq
    d = dprgen.Design("nh16")
    ex = _review_cache("nh16")["extracted"]
    old, boq.bills = boq.bills, lambda ctx: []
    try:
        t = trial(d, ex, "x")
    finally:
        boq.bills = old
    assert t["seeded"] and not t["found"]


def test_reads_headers_below_a_preamble_and_skips_subtotals():
    b, = book([[1, "Kerb", "Rmt", 10, 5, 50], [None, "Sub Total", None, None, None, 50], [2, "Drain", "m", 2, 5, 10], [None, "Grand Total", None, None, None, 60]],
              before=[["Name of work"], [None]])
    assert (b["no"], len(b["items"]), b["sum"], b["total"]["value"], b["total"]["cell"]) == ("3", 2, 60, 60, "F7")
    assert b["items"][0]["cells"]["qty"] == "D4" and b["items"][0]["unit_std"] == "m"


def test_a_sheet_that_is_not_a_bill_is_left_alone():
    assert book([[1, 2, 3, 4, 5, 6]], head=["Chainage", "Description", "Area", "Length", "Volume", "x"]) == []


def test_broken_cells_are_counted_not_guessed():
    b, = book([[1, "Kerb stone", "m", 10, 5, "#REF!"], [2, "Drain", "m", 2, 5, 10]])
    assert (b["unread"], len(b["items"])) == (1, 1)


@pytest.mark.parametrize("u,std", [("Cu.M", "cum"), ("m3", "cum"), ("Sqm", "sqm"), ("R.M.", "m"), ("Each", "nos"), ("MT", "t"), ("L.S.", "ls"), ("bag", None), (None, None)])
def test_units(u, std):
    assert norm_unit(u) == std


def test_similar_wording():
    assert _same_words("RCC lined drain", "RCC lined drain (incl. all labour)")
    assert not _same_words("RCC M30 in slab", "RCC M35 in slab")
    assert not _same_words("Granular sub-base, main carriageway", "Granular sub-base, service roads")


def test_gap_reads_numbers_with_commas():
    from app.risk import explain
    r = _review_cache("nh16")
    o = next(o for o in r["observations"] if o["title"].startswith("Median kerb"))
    assert explain(r, o["id"], "nh16")["gap"].startswith("29,893 m")
