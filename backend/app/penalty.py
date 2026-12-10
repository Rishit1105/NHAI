"""Penalty bands: how far a DPR's key quantities moved between submissions, against the bands in the consultant's contract.

NHAI's DPR consultancy contract (GCC clause 7 of the model RFP) deducts from the consultant's fee when, later on,
the land to be acquired differs from the DPR by more than ±5 %, utility shifting cost by more than ±10 %, a
consultant-caused change of scope raises cost by more than 10 %, or traffic data differ by more than 25 % on
resurvey. At appraisal the final figures are not known yet. What is known is how much each figure moved between
the consultant's own versions: a move beyond its band between versions is an early sign that the DPR figure is
not settled. PRAMAAN shows the figures and the moves; it does not compute any penalty.
"""
from __future__ import annotations

BANDS = [
    # key, what, band (fraction), what the contract compares, how PRAMAAN reads it
    ("land", "Land acquisition provision", 0.05, "Land to be acquired, DPR against final", "Cost line for land acquisition in the estimate"),
    ("utility", "Utility shifting cost", 0.10, "Utility shifting cost, DPR against actual", "Utility shifting line of the estimate"),
    ("civil", "Civil cost", 0.10, "Cost rise from a consultant-caused change of scope", "Total civil cost of the estimate"),
    ("traffic", "Design-year traffic", 0.25, "Traffic or axle-load data on resurvey", "PCU in the DPR's lane configuration table"),
]
SOURCE = "Model RFP for DPR consultancy, GCC clause 7 (as summarised in docs/06_Research_NHAI_Needs.md)"


def figures(ex: dict) -> dict:
    out: dict = {}
    tot = ((ex.get("cost_estimate") or {}).get("totals") or {})
    for x in tot.values():
        if not isinstance(x, dict):
            continue
        lab = (x.get("label") or "").lower()
        if "land acq" in lab and "land" not in out:
            out["land"] = {"value": x["amount"], "ev": x.get("ev")}
        if lab.startswith("utility shifting") and "utility" not in out:
            out["utility"] = {"value": x["amount"], "ev": x.get("ev")}
        if lab == "total civil cost" and "civil" not in out:
            out["civil"] = {"value": x["amount"], "ev": x.get("ev")}
    lc = (ex.get("dpr_main") or {}).get("lane_config")
    if lc and lc.get("pcu"):
        out["traffic"] = {"value": lc["pcu"], "ev": lc.get("ev")}
    return out


def compare(old: dict, new: dict | None) -> dict:
    a, b = figures(old), figures(new) if new is not None else {}
    rows = []
    for key, what, band, contract, how in BANDS:
        x, y = a.get(key), b.get(key)
        row = {"key": key, "what": what, "band": band, "contract": contract, "how": how,
               "old": x and x["value"], "new": y and y["value"], "old_ev": x and x["ev"], "new_ev": y and y["ev"], "change": None}
        if new is None:
            row["status"] = "one_version" if x else "not_stated"
        elif not x or not y:
            row["status"] = "not_stated"
        else:
            ch = (y["value"] - x["value"]) / x["value"] if x["value"] else None
            row["change"] = None if ch is None else round(ch, 4)
            row["status"] = "beyond" if ch is not None and abs(ch) > band else ("near" if ch is not None and abs(ch) > band * 0.6 else "within")
        rows.append(row)
    return {"rows": rows, "source": SOURCE, "beyond": sum(1 for r in rows if r["status"] == "beyond")}
