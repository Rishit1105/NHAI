import pytest

from app import carbon as C


def ex(items):
    return {"cost_estimate": {"file": "x.xlsx", "boq": [{"sheet": "Bill-3", "items": [{"code": f"3.{i}", "desc": d, "unit": u, "qty": q, "amount": a, "row": i + 2} for i, (d, u, q, a) in enumerate(items)]}]}}


def test_weighs_and_counts():
    d = C.estimate(ex([("Bituminous concrete, main carriageway", "cum", 1000, 100), ("Granular sub-base", "cum", 1000, 50), ("Pavement quality concrete M40", "cum", 100, 50)]), 10000, 4)
    asphalt = 1000 * 2.4 * 39.21249 / 1000
    agg = 1000 * 2.2 * 7.80307 / 1000
    conc = 100 * 2.4 * 118.80307 / 1000
    assert d["co2_t"] == pytest.approx(asphalt + agg + conc, abs=0.2)
    assert d["per_km"] == pytest.approx(d["co2_t"] / 10, abs=0.1) and d["per_lane_km"] == pytest.approx(d["co2_t"] / 40, abs=0.1)
    assert d["covered_share"] == 1 and [x["material"] for x in d["by_material"]] == ["Aggregates", "Asphalt", "Concrete"]


@pytest.mark.parametrize("desc, unit", [("Embankment with approved borrow material", "cum"), ("Bituminous concrete", "sqm"), ("Interlocking concrete paver blocks", "sqm"),
                                        ("Median kerb with kerb channel", "m"), ("Metal beam crash barrier", "m"), ("Providing and applying tack coat with bitumen emulsion", "sqm")])
def test_not_counted(desc, unit):
    d = C.estimate(ex([(desc, unit, 10, 7)]))
    assert d["co2_t"] == 0 and d["left_count"] == 1 and d["covered_share"] == 0


def test_saving():
    assert C.saving(1000, 0.2, 39.21249, 28.68398) == pytest.approx(2.1057, abs=1e-3)


def test_recycling_only_where_a_factor_exists():
    d = C.estimate(ex([("Bituminous concrete", "cum", 10, 1), ("Pavement quality concrete", "cum", 10, 1)]))
    assert [r["material"] for r in d["recycle"]] == ["Asphalt"]


def test_taking_up_the_old_road_is_not_new_material():
    d = C.estimate(ex([("Dismantling existing bituminous pavement", "cum", 100, 5), ("Bituminous concrete", "cum", 1000, 1)]))
    assert len(d["items"]) == 1 and d["recycle"][0]["available"] == 240


def test_no_boq():
    assert C.estimate({}) is None
