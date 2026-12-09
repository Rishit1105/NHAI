import json
from pathlib import Path

from app import ner

GOLD = [json.loads(x) for x in (Path(__file__).parent / "data" / "ner_gold.jsonl").read_text().splitlines() if x.strip()]


def test_gold_set():
    s = ner.score(GOLD)
    assert s["precision"] >= 0.97 and s["recall"] >= 0.95, s["misses"]


def test_normalised_values():
    n = {e["type"]: e["norm"] for e in ner.tag("Cost Rs 1,24,56,000 for 1,850,000 cum at 12+300. Two underpasses and VUPs.")}
    assert n["MONEY"] == "₹12,456,000" and n["QUANTITY"] == "1,850,000 m³" and n["CHAINAGE"] == "12+300"
    assert [e["norm"] for e in ner.tag("underpasses, VUPs, box culverts")] == ["underpass", "VUP", "box culvert"]


def test_no_entities_in_dates_and_versions():
    assert ner.tag("Version 2.3 of 12.03.2026, revised on 1 April.") == []
