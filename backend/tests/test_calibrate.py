from app import calibrate as C
from app.rules import packs


def fs(rule, n, sev="Major"):
    return [{"id": f"{rule}-{i}", "rule_id": rule, "severity": sev} for i in range(n)]


def test_wilson():
    lo, hi = C.wilson(9, 10)
    assert 0.6 < lo < 0.9 < hi <= 1
    assert C.wilson(0, 0) == (0.0, 1.0)


def test_suggestions_need_enough_evidence():
    f = fs("A", 12) + fs("B", 12) + fs("C", 3) + fs("D", 12)
    rv = {}
    for i in range(11):
        rv[f"A-{i}"] = {"status": "rejected"}
    for i in range(12):
        rv[f"B-{i}"] = {"status": "modified", "severity": "Minor"}
    for i in range(3):
        rv[f"C-{i}"] = {"status": "rejected"}
    for i in range(12):
        rv[f"D-{i}"] = {"status": "rejected" if i % 2 else "accepted"}
    out = C.calibrate(f, rv, {"A": "Rule A"})
    by = {r["rule_id"]: r for r in out["rules"]}
    assert by["A"]["suggest"] == {"enabled": False} and by["A"]["title"] == "Rule A"
    assert by["B"]["suggest"] == {"severity": "Minor"} and by["B"]["moves"] == {"Minor": 12}
    assert by["C"]["suggest"] is None and "3 of 8" in by["C"]["why"]
    assert by["D"]["suggest"] is None
    assert out["suggestions"] == 2 and out["decided"] == 3 + 11 + 12 + 12


def test_pack_is_valid():
    out = C.calibrate(fs("CST-08", 10), {f"CST-08-{i}": {"status": "modified", "severity": "Advisory"} for i in range(10)}, {})
    d = packs.parse(out["pack"])
    assert d["rules"] == {"CST-08": {"severity": "Advisory"}}


def test_nothing_decided():
    out = C.calibrate(fs("A", 5), {}, {})
    assert out["pack"] is None and out["decided"] == 0
