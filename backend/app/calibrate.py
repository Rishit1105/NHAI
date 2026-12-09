"""Severity calibration: what officers' decisions say about each rule.

For every rule, the decisions on its findings are counted: accepted as raised, accepted at another severity (modified), or
rejected. A suggestion is made only when the evidence is strong: at least MIN decisions, and the lower end of the 90 % Wilson
interval for the share above HALF. So a rule is never re-graded on two or three decisions. Suggestions are returned as a rule
pack, which an officer checks and saves on the Rule packs page; nothing changes by itself.
"""
from __future__ import annotations

import math
import time
from collections import Counter

MIN = 8
HALF = 0.5
Z = 1.645            # 90 % two-sided
SEVS = ("Critical", "Major", "Minor", "Advisory")


def wilson(k: int, n: int, z: float = Z) -> tuple[float, float]:
    if n == 0:
        return 0.0, 1.0
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, c - h), min(1.0, c + h)


def calibrate(findings: list[dict], reviews: dict, titles: dict[str, str]) -> dict:
    """findings: [{id, rule_id, severity}] across every DPR; reviews: obs_id -> {status, severity}"""
    per: dict[str, dict] = {}
    for o in findings:
        r = per.setdefault(o["rule_id"], {"rule_id": o["rule_id"], "title": titles.get(o["rule_id"], o["rule_id"]), "findings": 0,
                                           "accepted": 0, "modified": 0, "rejected": 0, "moves": Counter(), "raised": Counter()})
        r["findings"] += 1
        r["raised"][o["severity"]] += 1
        v = reviews.get(o["id"]) or {}
        st = v.get("status")
        if st == "accepted":
            r["accepted"] += 1
        elif st == "rejected":
            r["rejected"] += 1
        elif st == "modified":
            r["modified"] += 1
            to = v.get("severity")
            if to in SEVS and to != o["severity"]:
                r["moves"][to] += 1
    rules, pack = [], {}
    for r in per.values():
        n = r["accepted"] + r["modified"] + r["rejected"]
        out = {**{k: r[k] for k in ("rule_id", "title", "findings", "accepted", "modified", "rejected")}, "decided": n,
               "raised": r["raised"].most_common(1)[0][0], "moves": dict(r["moves"]), "suggest": None, "why": None}
        if n:
            out["accept_rate"] = round(r["accepted"] / n, 3)
            lo, hi = wilson(r["rejected"], n)
            out["reject_ci"] = [round(lo, 3), round(hi, 3)]
        if n < MIN:
            out["why"] = f"{n} of {MIN} decisions needed"
        else:
            to, k = (r["moves"].most_common(1)[0] if r["moves"] else (None, 0))
            lo_rej, _ = wilson(r["rejected"], n)
            lo_mov, _ = wilson(k, n)
            if lo_rej > HALF:
                out["suggest"] = {"enabled": False}
                out["why"] = f"Rejected {r['rejected']} times in {n}; at least {lo_rej:.0%} of its findings are likely not defects"
                pack[r["rule_id"]] = {"enabled": False}
            elif to and lo_mov > HALF:
                out["suggest"] = {"severity": to}
                out["why"] = f"Officers changed it to {to} {k} times in {n}; at least {lo_mov:.0%} likely belong at {to}"
                pack[r["rule_id"]] = {"severity": to}
            else:
                out["why"] = "Decisions do not clearly point elsewhere"
        rules.append(out)
    rules.sort(key=lambda x: (x["suggest"] is None, -x["decided"], x["rule_id"]))
    decided = sum(x["decided"] for x in rules)
    return {"rules": rules, "decided": decided, "findings": sum(x["findings"] for x in rules), "min": MIN, "confidence": 0.9,
            "suggestions": len(pack), "pack": to_yaml(pack) if pack else None}


def to_yaml(pack: dict) -> str:
    lines = [f"name: calibrated-{time.strftime('%Y%m%d')}",
             "description: Suggested by officers' decisions (PRAMAAN severity calibration). Check before use.", "rules:"]
    for rid, s in sorted(pack.items()):
        lines.append(f"  {rid}: {{{', '.join(f'{k}: {str(v).lower() if isinstance(v, bool) else v}' for k, v in s.items())}}}")
    return "\n".join(lines) + "\n"
