import pytest

from app import land as L


def dpr(**b):
    return {"schedule_a": {"row": [{"from": 0, "to": 1000, "values": [45.0], "ev": {"page": 1}}, {"from": 1000, "to": 2000, "values": [60.0]}],
                           "land_use": [{"from": 0, "to": 1000, "text": "1 0+000 1+000 Agricultural"}, {"from": 1000, "to": 2000, "text": "Built-up near X"}]},
            "schedule_b": {"paved_width_open": {"value": 25.0}, "paved_width_builtup": {"value": 27.0}, "median_width": {"value": 5.0}, **b}}


def flat(h):
    return [{"ch": 0, "frl": h, "ground": 0}, {"ch": 2000, "frl": h, "ground": 0}]


def test_width_adds_up():
    d = L.estimate(dpr(), flat(3.0))
    b = d["bins"][0]
    assert b["need"] == 25 + 5 + 4 + 12 + 6 == 52            # road, median, shoulders, two 2:1 slopes on 3 m, margins
    assert b["extra"] == 7 and d["extra_ha"] == pytest.approx(0.7) and d["short_km"] == 1.0
    assert d["by_use"] == [{"use": "Agricultural", "ha": 0.7}]


def test_enough_land():
    d = L.estimate(dpr(), flat(0.5))
    assert d["extra_ha"] == 0 and d["by_use"] == []


def test_cutting_needs_the_same_as_a_bank():
    assert L.estimate(dpr(), flat(-3.0))["bins"][0]["need"] == 52


def test_walls_take_no_slope():
    d = L.estimate(dpr(tcs=[{"from": 0, "to": 1000, "tcs": "TCS-8A", "desc": "Approach to VUP with RS wall"}]), flat(6.0))
    assert d["bins"][0]["bank"] == 0 and d["bins"][-1]["bank"] == 24


def test_service_and_slip_road_counted_once():
    s = {"from": 0, "to": 1000, "lhs": 1000, "rhs": 0, "width": 7.0}
    assert L.estimate(dpr(service_roads=[s], slip_roads=[s]), flat(3.0))["bins"][0]["side"] == 9


def test_impossible_width_is_reported_not_used():
    d = L.estimate(dpr(service_roads=[{"from": 0, "to": 1000, "lhs": 1000, "rhs": 1000, "width": 550.0}]), flat(3.0))
    assert d["bins"][0]["side"] == 18 and d["odd"][0]["width"] == 550


def test_no_ground_level_is_said():
    d = L.estimate(dpr(), [])
    assert d["assumed"]["no_ground"] == 1 and d["bins"][0]["bank"] == 4 * L.PLAIN_H


def test_steeper_slope_needs_less():
    assert L.estimate(dpr(), flat(5), slope=1.5)["extra_ha"] < L.estimate(dpr(), flat(5), slope=3)["extra_ha"]


def test_provision_per_hectare():
    ex = {**dpr(), "dpr_main": {"cost_totals": {"la": {"label": "Cost of Land Acquisition (Lump Provision)", "amount": 7e6}}}}
    assert L.estimate(ex, flat(3.0))["provision"]["per_ha"] == 10_000_000
    assert L.estimate(ex, flat(0.5))["provision"]["per_ha"] is None


@pytest.mark.parametrize("ex", [{}, {"schedule_a": {"row": []}}, {"schedule_a": dpr()["schedule_a"]}])
def test_nothing_to_go_on(ex):
    assert L.estimate(ex, []) is None


def test_csv():
    assert "Agricultural" in L.to_csv(L.estimate(dpr(), flat(3.0)))
