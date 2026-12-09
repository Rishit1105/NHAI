from app import workload as W

D = 86400.0


def dpr(cid, sevs):
    return {"cid": cid, "name": cid.upper(), "synthetic": True, "observations": [{"id": f"{cid}{i}", "severity": s} for i, s in enumerate(sevs)]}


def test_states_and_order():
    now = 100 * D
    dprs = [dpr("a", ["Major", "Minor"]), dpr("b", ["Critical"]), dpr("c", ["Minor"]), dpr("d", ["Major"])]
    received = {"a": now - 2 * D, "b": now - 18 * D, "c": now - 30 * D, "d": now - 30 * D}
    reviews = {"d0": {"status": "accepted"}, "a0": {"status": "rejected"}}
    audit = [{"id": 1, "ts": now - D, "obs_id": "a0", "action": "rejected", "officer": "EE"}, {"id": 2, "ts": now - 9 * D, "obs_id": "d0", "action": "accepted", "officer": "SE"}]
    b = W.board(dprs, reviews, received, audit, now)
    assert [r["cid"] for r in b["dprs"]] == ["c", "b", "a", "d"]
    assert [r["state"] for r in b["dprs"]] == ["overdue", "soon", "on track", "done"]
    a = b["dprs"][2]
    assert a["decided"] == 1 and a["pending"] == {"Minor": 1} and a["officers"] == ["EE"] and a["per_day_needed"] == round(1 / 19, 1)
    assert b["totals"] == {"dprs": 4, "findings": 5, "pending": 3, "overdue": 1, "soon": 1, "critical_open": 1}
    assert [(o["officer"], o["week"]) for o in b["officers"]] == [("EE", 1), ("SE", 0)]


def test_sla_setting_changes_due():
    b = W.board([dpr("a", ["Minor"])], {}, {"a": 0.0}, [], 10 * D, sla_days=7)
    assert b["dprs"][0]["state"] == "overdue" and b["dprs"][0]["days_left"] == -3
