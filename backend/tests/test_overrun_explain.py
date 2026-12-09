import math

import pytest

from app.ml import overrun as O

pytestmark = pytest.mark.skipif(not O.available(), reason="overrun model not trained")
P = [{"name": "6L of Panipat to Karnal section of NH-44", "agency": "NHAI", "state": "Haryana", "cost_cr": 1350, "duration_months": 30},
     {"name": "2L with paved shoulder, Imphal to Moreh", "agency": "NHIDCL", "state": "Manipur", "cost_cr": 420, "duration_months": 24, "length_km": 60}]


@pytest.mark.parametrize("p", P)
def test_shap_adds_up_to_the_prediction(p):
    e, pr = O.explain(p), O.predict(p)
    c = e["cost"]
    assert abs(c["p"] - pr["p_cost_overrun"]) < 0.002
    assert abs(c["base_logodds"] + sum(r["logodds"] for r in c["rows"]) - c["logodds"]) < 0.01
    t = e["time"]
    assert abs(t["base_logodds"] + sum(r["logodds"] for r in t["rows"]) - t["logodds"]) < 0.01
    assert t["window"] == [p["duration_months"], p["duration_months"] + 11]
    assert all(r["feature"] not in ("north_east", "hill_state", "elapsed") for r in c["rows"] + t["rows"])


def test_state_moves_the_explanation():
    a, b = O.explain(P[0])["cost"], O.explain({**P[0], "state": "Manipur"})["cost"]
    sa = next(r["logodds"] for r in a["rows"] if r["feature"] == "state")
    sb = next(r["logodds"] for r in b["rows"] if r["feature"] == "state")
    assert sa != sb


def test_calibration():
    c = O.calibration()["late12"]
    assert c["n"] > 0 and 0 <= c["ece"] < 0.2 and c["brier"] is not None
    assert math.isclose(c["ece"], sum(b["n"] * abs(b["predicted"] - b["observed"]) for b in c["bins"]) / c["n"], abs_tol=1e-3)
