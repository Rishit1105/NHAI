"""How well the BOQ checks find errors: bills with errors planted at random, written to a workbook, read back and checked.

The bills, the planted errors and the checks have one author, so this measures whether the checks work, not how they do on
a real consultant's workbook.
"""
from __future__ import annotations

import copy
from collections import Counter

import openpyxl

PER_PACKAGE = 20


def trial(design, data: dict, seed: str) -> dict:
    from . import dprboq
    from .extract.boq import extract_boq
    from .rules.engine import RULES, Ctx
    boq = dprboq.make(design, seed)
    wb = openpyxl.Workbook()
    dprboq.write_sheets(wb, boq)
    d = {**data, "cost_estimate": {**copy.deepcopy(data["cost_estimate"]), "boq": extract_boq(wb)}}
    for b in boq["bills"]:
        d["cost_estimate"]["subestimates"][b["no"]]["amount"] = b["recap"]
    ctx = Ctx(d=d)
    for r in RULES:
        if r.fn.__module__.endswith("rules.boq"):
            r.fn(ctx, r)
    sheets = lambda o: {e.get("sheet") for e in o["evidence"]}     # noqa: E731
    places = {k["sheet"] for k in boq["defects"]}
    found = [k for k in boq["defects"] if any(o["rule_id"] == k["rule"] and k["sheet"] in sheets(o) and (not k["code"] or f"{k['code']} |" in " ".join(e["row_text"] for e in o["evidence"]))
                                              for o in ctx.obs)]
    return {"seeded": boq["defects"], "found": found, "findings": len(ctx.obs), "false": [o for o in ctx.obs if not sheets(o) & places]}


def score(per: int = PER_PACKAGE) -> dict:
    from . import dprgen
    from .twin.model import _review_cache
    seeded, found, false, n, findings = Counter(), Counter(), 0, 0, 0
    for cid in dprgen.PROFILES:
        data, design = _review_cache(cid)["extracted"], dprgen.Design(cid)
        for k in range(per):
            t = trial(design, data, f"score::{cid}::{k}")
            n += 1
            seeded.update(x["defect"] for x in t["seeded"])
            found.update(x["defect"] for x in t["found"])
            false += len(t["false"])
            findings += t["findings"]
    return {"boqs": n, "seeded": sum(seeded.values()), "found": sum(found.values()), "findings": findings, "false_alarms": false,
            "by_kind": [{"kind": k, "seeded": v, "found": found[k]} for k, v in sorted(seeded.items())]}
