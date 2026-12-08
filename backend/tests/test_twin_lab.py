from app.twin import lab
from app.twin.sim import CorridorSim

CRUST = {k: {"mcw": v} for k, v in {"BC": 50, "DBM": 80, "Reinforced WMM": 250, "GSB": 200}.items()}


def dpr(**over):
    return {"dpr_main": {"pavement_flexible": CRUST, "msa_design": {"value": 70.0}, "cbr_design": {"value": 10.0}, "design_life": {"value": 20.0}, **over},
            "schedule_b": {"pavement_min": {"flexible": {"BC": {"value": 50}, "DBM": {"value": 100}, "Reinforced WMM": {"value": 250}, "GSB": {"value": 200}}}}}


def test_a_thinner_crust_gets_rough_sooner():
    p = lab.pavement(dpr())
    assert len(p["dpr"]["alone"]) == 21
    assert p["dpr"]["alone"][-1] > p["schedule_b"]["alone"][-1]
    assert max(p["dpr"]["renewed"]) < max(p["dpr"]["alone"])


def test_no_prediction_without_the_inputs():
    assert lab.pavement({}) is None
    assert lab.pavement(dpr(msa_design=None)) is None


def test_timeline_runs_from_nothing_to_complete():
    t = lab.timeline(CorridorSim("nh275"), steps=8)
    built = [f["built"] for f in t["frames"]]
    assert built[0] == 0 and built == sorted(built) and built[-1] > 0.999
    assert all(v >= 0.99 for v in t["frames"][-1]["structures"])
    assert len(t["frames"]) == 9
