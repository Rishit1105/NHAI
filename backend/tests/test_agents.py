import copy
import time

from fastapi.testclient import TestClient

from app import agents
from app.twin.model import _review_cache


def test_critic_confirms_and_catches():
    obs = [o for o in _review_cache("nh275")["observations"] if o["severity"] in ("Critical", "Major")]
    assert all(agents.critique(o, "nh275")["verdict"] != "needs officer attention" for o in obs)
    bad = copy.deepcopy(next(o for o in obs if o["evidence"][0].get("page")))
    bad["evidence"][0]["file"] = "not-there.pdf"
    assert agents.critique(bad, "nh275")["verdict"] == "needs officer attention"
    bad = copy.deepcopy(next(o for o in obs if o["evidence"][0].get("page") and isinstance(o.get("extracted"), (int, float))))
    bad["extracted"] = 987654.321
    assert agents.critique(bad, "nh275")["verdict"] != "confirmed"


def test_planner():
    p = agents.plan([{"role": "dpr_main", "file": "a.pdf"}, {"role": "schedule_b", "file": "b.pdf"}])
    run = {a["area"]: a["run"] for a in p["areas"]}
    assert run["technical"] and not run["cost"] and run["schedules"]


def test_full_run_matches_stored_review():
    from app.main import app
    c = TestClient(app)
    rid = c.post("/api/agents/run?cid=nh275").json()["id"]
    for _ in range(240):
        r = c.get(f"/api/agents/run/{rid}").json()
        if r["status"] != "running":
            break
        time.sleep(0.5)
    assert r["status"] == "done", r.get("error")
    assert r["result"]["matches_stored_review"] and [s["agent"] for s in r["steps"]][0] == "planner" and r["steps"][-1]["agent"] == "writer"
    assert all(s["status"] == "done" and s["sha"] for s in r["steps"])
