"""Accuracy assessment by mutation testing.

Ground-truth labels for a real DPR are scarce, so PRAMAAN measures detection power by *injecting known
defects* into the extracted evidence graph of the real NH-753B DPR (the kind of errors reviewers actually find:
wrong chainage, wrong length, missing row, under-designed layer, arithmetic slip in the estimate…) and checking
whether the rule engine raises a new observation that points at the mutated item. Precision is measured live
from officer accept/reject decisions in the review workflow.
"""
from __future__ import annotations

import copy
import random
import time

from .rules.engine import run_rules

MUTATORS = []


def mut(name, area):
    def deco(fn):
        MUTATORS.append((name, area, fn))
        return fn
    return deco


@mut("TCS row length typo", "schedule")
def m1(d, rnd):
    t = rnd.choice(d["schedule_b"]["tcs"])
    t["length"] += rnd.choice([-50, 30, 100, 10])
    return t["from"]


@mut("TCS chainage gap", "schedule")
def m2(d, rnd):
    rows = d["schedule_b"]["tcs"]
    i = rnd.randrange(1, len(rows) - 1)
    rows[i]["from"] += 40
    rows[i]["length"] = rows[i]["to"] - rows[i]["from"]
    return rows[i]["from"]


@mut("TCS type differs between documents", "schedule")
def m3(d, rnd):
    t = rnd.choice(d["tcs_schedule"]["tcs"])
    t["tcs"] = "TCS-2" if t["tcs"] != "TCS-2" else "TCS-1"
    return t["from"]


@mut("Slip-road chainage shifted", "schedule")
def m4(d, rnd):
    x = rnd.choice([s for s in d["schedule_b"]["slip_roads"] if s["tcs"]])
    x["from"] -= 150
    return x["from"]


@mut("Service road row deleted", "schedule")
def m5(d, rnd):
    rows = d["schedule_b"]["service_roads"]
    x = rows.pop(rnd.randrange(len(rows)))
    return x["from"]


@mut("Underpass moved off approach section", "schedule")
def m6(d, rnd):
    tcs = d["schedule_b"]["tcs"]
    std = [t for t in tcs if t["tcs"] == "TCS-1" and t["to"] - t["from"] > 300]
    v = rnd.choice(d["schedule_b"]["vup"] + d["schedule_b"]["lvup"])
    t = rnd.choice(std)
    v["ch"] = (t["from"] + t["to"]) / 2
    return v["ch"]


@mut("Structure omitted from Schedule B list", "completeness")
def m7(d, rnd):
    key = rnd.choice(["vup", "lvup", "pup", "new_major_bridges", "new_pipe_culverts"])
    lst = d["schedule_b"][key]
    x = lst.pop(rnd.randrange(len(lst)))
    return x["ch"]


@mut("Schedule A total mistyped", "completeness")
def m8(d, rnd):
    k = rnd.choice(["box_culverts", "major_bridges", "canal_syphon"])
    d["schedule_a"]["structure_totals"][k]["value"] += rnd.choice([-1, 1, 2])
    return None


@mut("Pavement layer below contract minimum", "technical")
def m9(d, rnd):
    k = rnd.choice(["DBM", "Reinforced WMM", "GSB"])
    d["dpr_main"]["pavement_flexible"][k]["mcw"] -= rnd.choice([10, 25, 50])
    return None


@mut("Curve radius below absolute minimum", "technical")
def m10(d, rnd):
    h = rnd.choice([x for x in d["curve_report"]["hcr"] if x["radius"] and 400 <= x["radius"] < 5000])
    h["radius"] = rnd.choice([180, 200, 240])
    return h["start"]


@mut("Gradient steeper than limiting", "technical")
def m11(d, rnd):
    v = rnd.choice(d["curve_report"]["vcr"][1:-2])
    v["g_out"] = rnd.choice([0.036, -0.041, 0.045])
    return v["pvi"]


@mut("Crest curve K below ISD", "technical")
def m12(d, rnd):
    v = rnd.choice([x for x in d["curve_report"]["vcr"] if x["curve"] == "Crest" and x["K"]])
    kt = d["curve_report"]["k_table"].get(int(v["speed"])) or d["curve_report"]["k_table"][str(int(v["speed"]))]
    v["K"] = round(kt["isd"] * 0.7, 1)
    v["L"] = v["K"] * v["A"] * 100
    return v["pvi"]


@mut("Underpass vertical clearance reduced", "technical")
def m13(d, rnd):
    v = rnd.choice(d["schedule_b"]["vup"])
    v["vertical_clearance"] = 5.0
    return v["ch"]


@mut("Sub-estimate amount changed in report", "cost")
def m14(d, rnd):
    k = rnd.choice([k for k in d["dpr_main"]["cost_subestimates"] if k not in ("8", "14", "17")])
    d["dpr_main"]["cost_subestimates"][k]["amount"] *= rnd.choice([1.01, 0.97, 1.1])
    return None


@mut("GST computed on wrong base", "cost")
def m15(d, rnd):
    d["cost_estimate"]["totals"]["gst"]["amount"] *= 1.02
    return None


@mut("Separator side changed", "schedule")
def m16(d, rnd):
    s = rnd.choice([x for x in d["schedule_b"]["separators"] if x["lhs"] and x["rhs"]])
    s["rhs"] = None
    return s["from"]


@mut("Box-culvert chainage shifted 20 m (no cross-reference exists)", "completeness")
def m17(d, rnd):
    v = rnd.choice(d["schedule_b"]["new_box_culverts"])
    v["ch"] += 20
    return v["ch"]


def _keys(obs):
    return {(o["rule_id"], o["title"]) for o in obs}


def run(n_per=6, seed=7) -> dict:
    from .twin.model import _review_cache
    base_data = _review_cache()["extracted"]
    from .pipeline import build_gazetteer
    base_data = copy.deepcopy(base_data)
    base_data["gazetteer"] = set()
    t0 = time.time()
    base = run_rules(base_data)
    base_keys = _keys(base["observations"])
    rnd = random.Random(seed)
    rows = []
    trials = []
    for name, area, fn in MUTATORS:
        hit = 0
        loc = 0
        for k in range(n_per):
            d = copy.deepcopy(base_data)
            try:
                ch = fn(d, rnd)
            except (IndexError, KeyError, ValueError):
                continue
            res = run_rules(d)
            new = [o for o in res["observations"] if (o["rule_id"], o["title"]) not in base_keys]
            ok = bool(new)
            located = ok and (ch is None or any(o["ch_from"] is not None and (o["ch_from"] - 400) <= ch <= ((o["ch_to"] or o["ch_from"]) + 400) for o in new))
            hit += ok
            loc += located
            trials.append({"mutation": name, "detected": ok, "located": located, "new_observations": [o["title"] for o in new[:3]]})
        rows.append({"mutation": name, "area": area, "trials": n_per, "detected": hit, "located": loc, "recall": round(hit / n_per, 3)})
    # null control: unmodified data must raise no new observation (false-alarm rate)
    fa = 0
    for k in range(n_per):
        res = run_rules(copy.deepcopy(base_data))
        fa += bool([o for o in res["observations"] if (o["rule_id"], o["title"]) not in base_keys])
    tot = sum(r["trials"] for r in rows)
    det = sum(r["detected"] for r in rows)
    return {"mutations": rows, "trials": trials[:80], "overall_recall": round(det / tot, 3), "total_trials": tot,
            "located_rate": round(sum(r["located"] for r in rows) / tot, 3), "base_observations": len(base["observations"]),
            "seconds": round(time.time() - t0, 1), "null_control": {"trials": n_per, "false_alarms": fa}, "method": __doc__.strip()}
