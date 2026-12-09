import json

import pytest

from app import interop as I
from app.twin.model import _review_cache, is_synthetic


@pytest.mark.parametrize("cid", ["nh275", "nh16", "ne4"])
def test_export_matches_schema(cid):
    try:
        r = _review_cache(cid)
    except Exception:
        pytest.skip("no synthetic DPR")
    reviews = {r["observations"][0]["id"]: {"status": "modified", "severity": "Minor", "officer": "EE", "comment": "ok", "updated": 1.8e9}}
    d = I.export(cid, r, reviews, "test", is_synthetic(cid))
    assert I.validate(d) == []
    assert d["observations"][0]["decision"] == {"status": "modified", "severity": "Minor", "officer": "EE", "comment": "ok", "at": "2027-01-15T08:00:00Z"}
    assert d["dpr"]["synthetic"] and all(x["sha256"] for x in d["dpr"]["documents"])
    json.dumps(d)       # plain JSON throughout


def test_validator_catches_mistakes():
    good = {"schema": I.ID, "generated_at": "x", "generator": {"name": "P", "engine": "e"}, "dpr": {"id": "a", "name": "b", "synthetic": True, "documents": []}, "observations": []}
    assert I.validate(good) == []
    assert I.validate({**good, "schema": "v2"})
    assert I.validate({**good, "extra": 1})
    assert I.validate({k: v for k, v in good.items() if k != "dpr"})
    o = {"id": "1", "rule": {"id": "R", "title": "t"}, "title": "t", "text": "t", "severity": "Severe", "area": {"key": "a", "label": "b"}, "chainage": {"from_m": None, "to_m": None},
         "requirement": {"code": "c", "clause": "c", "title": "t"}, "action": "a", "evidence": [], "machine_generated": True, "decision": {"status": "accepted", "severity": "Major"}}
    assert any("Severe" in e for e in I.validate({**good, "observations": [o]}))
