"""Workload and review deadlines: how far each DPR's review has got, and who is deciding.

A DPR counts as received when PRAMAAN first opens it (kept in the database, so re-running a review does not reset it). The
number of days allowed is an office setting, not a rule from any code; 21 is only PRAMAAN's starting value.
"""
from __future__ import annotations

import time
from collections import Counter, defaultdict

SLA_DAYS = 21
SOON = 5
DAY = 86400.0
SEVS = ["Critical", "Major", "Minor", "Advisory"]


def board(dprs: list[dict], reviews: dict, received: dict, audit: list[dict], now: float | None = None, sla_days: int = SLA_DAYS) -> dict:
    """dprs: [{cid, name, synthetic, observations}]"""
    now = time.time() if now is None else now
    by_obs = {}
    for a in audit:
        if a.get("obs_id"):
            by_obs.setdefault(a["obs_id"], []).append(a)
    rows = []
    for d in dprs:
        obs = d["observations"]
        pend = Counter(o["severity"] for o in obs if (reviews.get(o["id"]) or {}).get("status", "pending_review") == "pending_review")
        done = len(obs) - sum(pend.values())
        got = received.get(d["cid"], now)
        due = got + sla_days * DAY
        acts = [a for o in obs for a in by_obs.get(o["id"], [])]
        last = max((a["ts"] for a in acts), default=None)
        left = (due - now) / DAY
        state = "done" if not pend else "overdue" if left < 0 else "soon" if left <= SOON else "on track"
        rate = done / max((now - got) / DAY, 1)        # findings decided a day so far
        need = sum(pend.values()) / max(left, 1) if pend and left > 0 else None
        rows.append({"cid": d["cid"], "name": d["name"], "synthetic": d["synthetic"], "office": d.get("office"), "piu": d.get("piu"), "findings": len(obs), "decided": done, "pending": dict(pend),
                     "received": got, "due": due, "days_left": round(left, 1), "state": state, "last_action": last,
                     "officers": sorted({a["officer"] for a in acts}), "per_day": round(rate, 1), "per_day_needed": round(need, 1) if need is not None else None})
    order = {"overdue": 0, "soon": 1, "on track": 2, "done": 3}
    rows.sort(key=lambda r: (order[r["state"]], r["days_left"], -r["pending"].get("Critical", 0)))
    off = defaultdict(lambda: {"decisions": 0, "week": 0, "by": Counter(), "last": 0.0})
    for a in audit:
        if not a.get("obs_id"):
            continue
        o = off[a["officer"] or "Unknown"]
        o["decisions"] += 1
        o["week"] += a["ts"] > now - 7 * DAY
        o["by"][a["action"]] += 1
        o["last"] = max(o["last"], a["ts"])
    officers = sorted(({"officer": k, "decisions": v["decisions"], "week": v["week"], "by": dict(v["by"]), "last": v["last"]} for k, v in off.items()), key=lambda x: -x["decisions"])
    tot = Counter(r["state"] for r in rows)
    offices = defaultdict(lambda: {"dprs": 0, "pending": 0, "critical_open": 0, "overdue": 0})
    for r in rows:
        o = offices[r["office"] or "Not assigned"]
        o["dprs"] += 1
        o["pending"] += sum(r["pending"].values())
        o["critical_open"] += r["pending"].get("Critical", 0)
        o["overdue"] += r["state"] == "overdue"
    return {"dprs": rows, "officers": officers, "offices": [{"office": k, **v} for k, v in sorted(offices.items(), key=lambda kv: (-kv[1]["overdue"], -kv[1]["pending"]))],
            "sla_days": sla_days, "soon_days": SOON, "now": now,
            "totals": {"dprs": len(rows), "findings": sum(r["findings"] for r in rows), "pending": sum(sum(r["pending"].values()) for r in rows),
                       "overdue": tot["overdue"], "soon": tot["soon"], "critical_open": sum(r["pending"].get("Critical", 0) for r in rows)}}
