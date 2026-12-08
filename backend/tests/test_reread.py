from app import reread
from app.twin.model import _review_cache


def test_values_are_on_the_pages_they_cite():
    s = reread.score({"nh16": _review_cache("nh16")})
    assert s["values"] > 500 and s["found"] == s["values"], s["misses"]
    assert s["altered_found"] < s["values"] / 2


def test_a_wrong_value_is_noticed():
    r = _review_cache("nh16")
    doc = next(d for d in r["coverage"]["docs"] if d["role"] == "schedule_b")
    m = {"file": doc["file"], "page": 1, "text": "987654+321", "status": "checked"}
    s = reread.score({"nh16": {"coverage": {"docs": [doc], "marks": [m]}}})
    assert s["values"] == 1 and s["found"] == 0
