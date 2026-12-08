"""Plain-language risk explanation for an observation: what the DPR says, what is required, the gap, why it matters
and the suggested change. The evidence viewer draws it on the DPR page next to the highlighted value."""
from __future__ import annotations

import re

# severity → how risky, in words an appraisal committee uses
LEVEL = {
    "Critical": ("High risk", "Breaks a mandatory IRC / MoRTH or contract limit. It must be corrected before the DPR can be approved."),
    "Major": ("Significant risk", "A clear deviation that costs safety, money or time if built as drawn. Resolve it in this revision."),
    "Minor": ("Moderate risk", "A local inconsistency. Correct it so the documents agree before bidding."),
    "Advisory": ("Low risk", "Within the code but below the desirable value or worth a second look."),
}

# rule family → (what is at risk, why it matters)
WHY = {
    "TEC-01": ("Road safety", [
        "Vehicles must brake from the design speed to get round the bend; a tight curve on a fast road is where most run-off-road and head-on crashes happen.",
        "Loaded trucks can skid or overturn in the wet when superelevation and tyre friction cannot hold them.",
        "Building it as drawn needs a formal deviation with a speed restriction."]),
    "TEC-04": ("Road safety and comfort", [
        "Without a transition the curvature changes suddenly, so drivers drift across the lane while steering into the bend.",
        "The superelevation cannot be run out smoothly, leaving a twist that water ponds on."]),
    "TEC-05": ("Traffic flow and safety", [
        "Loaded trucks slow to a crawl on a steep climb, building queues and risky overtaking.",
        "On the way down, heavy vehicles depend on their brakes; brake fade raises the crash risk."]),
    "TEC-08": ("Road safety", [
        "A narrow median leaves less room for a crash barrier and recovery, so head-on cross-median crashes become more likely.",
        "It also limits future widening without new land."]),
    "DRG": ("Build from the wrong sheet", [
        "The contractor builds from the drawing but is paid from the schedule; where they differ, one of them becomes a claim.",
        "Quantities, land and the cost estimate follow whichever document was used, so the error spreads."]),
    "TEC-10": ("Pavement life and money", [
        "A thinner bituminous layer than the contract asks for strains more under each axle, so it cracks and ruts years earlier.",
        "The authority pays for repeated overlays, and the concessionaire builds less than the contract specifies."]),
    "CON-07": ("Road safety and approvals", [
        "A reduced design speed breaks the driver's expectation on a high-speed corridor; sudden speed drops cause rear-end and loss-of-control crashes.",
        "Each stretch needs a justified, approved deviation."]),
    "CON": ("Contract and quantities", [
        "When the DPR and the schedules disagree, the contractor prices one and builds the other; this leads to change-of-scope claims and disputes.",
        "Quantities in the BOQ may be wrong, so the cost estimate and the bid are wrong too."]),
    "CST": ("Project cost", [
        "An arithmetic or cross-document cost mismatch changes the sanctioned project cost and the bid price.",
        "Errors like this draw audit objections and delay approval."]),
    "SCH-02": ("Scope coverage", ["A chainage gap means part of the road has no typical cross-section, so it is neither designed nor priced."]),
    "SCH-04": ("Quantities and land", ["Service and slip road lengths that do not add up change quantities, cost and the land to be acquired."]),
    "SCH-06": ("Road safety for local traffic", [
        "Without the service road, tractors, two-wheelers and pedestrians share the highway with fast traffic, the most common cause of fatal crashes on rural highways.",
        "Local access ends up as unauthorised median cuts."]),
    "SCH-07": ("Road safety for local traffic", ["Without a separator, slow local traffic on the service road can drift into the main carriageway."]),
    "SCH-08": ("Structure approaches", [
        "A grade-separated structure needs approach embankments with retaining walls; leaving them out makes the structure unbuildable as drawn or forces abrupt grades.",
        "The approaches are a large cost that the estimate does not carry."]),
    "SCH-09": ("Pavement type", ["Different clauses ask for different pavement on the same stretch, so the wrong pavement may be built and paid for."]),
    "SCH-10": ("Scope", ["Deficient or realigned stretches outside the reconstruction scope stay unimproved after the project."]),
}


def _num(x) -> float | None:
    if isinstance(x, (int, float)):
        return float(x)
    m = re.search(r"-?\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d)", "", str(x or "")))     # 69,749 is one number
    return float(m.group()) if m else None


def _unit(x) -> str:
    """the unit after the first number: '≥ 250 m (abs.)' → 'm', '≤ 2.5% (ruling)' → '%'"""
    m = re.search(r"-?\d+(?:\.\d+)?\s*(km/h|mm|cm|km|m²|m³|msa|ha|%|m)(?![a-zA-Z])", str(x or ""))
    return m.group(1) if m else ""


def _fmt(v: float) -> str:
    if abs(v) >= 1e5:
        s, neg = f"{abs(round(v)):d}", v < 0
        head, tail = s[:-3], s[-3:]
        head = re.sub(r"(\d)(?=(\d\d)+$)", r"\1,", head)
        return ("-" if neg else "") + (f"{head},{tail}" if head else tail)
    return f"{v:.2f}".rstrip("0").rstrip(".")


def _show(x, unit: str) -> str | None:
    """'230.0' → '230 m'; text values stay as they are"""
    if x is None:
        return None
    if isinstance(x, (int, float)) or re.fullmatch(r"\s*-?\d+(?:\.\d+)?\s*", str(x)):
        n = float(x)
        return f"{_fmt(n)}{'' if unit == '%' else ' '}{unit}".strip() if unit else _fmt(n)
    return str(x)


def explain(review: dict, obs_id: str, cid: str = "nh753b") -> dict:
    o = next((x for x in review["observations"] if x["id"] == obs_id), None)
    if o is None:
        raise KeyError(obs_id)
    sev = o.get("severity_final") or o["severity"]
    level, meaning = LEVEL.get(sev, LEVEL["Advisory"])
    rid = o["rule_id"]
    area, why = WHY.get(rid) or WHY.get(rid.split("-")[0]) or ("Compliance", [])
    req = o["requirement"]
    clause = f"{req.get('code', '')} {req.get('clause', '')}".strip()
    found, need = o.get("extracted"), o.get("expected")
    unit = _unit(need) or _unit(found)
    gap = None
    a, b = _num(found), _num(need)
    if a is not None and b is not None and b:
        diff = b - a
        sign = str(need).strip()[:1]
        short = (sign in "≥>" and a < b) or (sign in "≤<" and a > b) or (sign not in "≥>≤<" and a != b)
        if short:
            word = "short" if sign in "≥>" else "over the limit" if sign in "≤<" else "off"
            amount = f"{_fmt(abs(diff))}{'' if unit == '%' else ' '}{unit}".strip() if unit else _fmt(abs(diff))
            gap = f"{amount} {word} ({abs(diff) / abs(b) * 100:.0f}%)"
    fix = None
    try:
        from . import fixes
        f = fixes.propose(review, obs_id, cid)
        rec = next((x for x in f["options"] if x["recommended"]), None)
        fix = {"title": f["title"], "summary": f["summary"], "option": rec["label"] if rec else None, "cost_cr": rec["cost_cr"] if rec else None,
               "effects": [e for e in (rec["effects"] if rec else []) if e["before"] != e["after"]][:3], "story": bool(f.get("story"))}
    except Exception:
        fix = {"title": o["action"], "summary": "", "option": None, "cost_cr": None, "effects": [], "story": False}
    # which evidence shows the DPR's value and which shows the requirement
    marks = []
    for e in o["evidence"]:
        lab = (e.get("label") or e.get("doc_title") or "").strip()
        is_ref = bool(re.search(r"schedule|minimum|required|irc|morth|code|limit|table", lab, re.I)) and e.get("doc") != "dpr_main"
        v = e.get("value")
        role = "found" if (v is not None and a is not None and _num(v) == a and not is_ref) else ("reference" if is_ref else "found")
        marks.append({"role": role, "label": lab, "value": None if v is None else str(v)})
    why_all = ([fix["summary"]] if fix and fix.get("summary") else []) + why
    return {"id": o["id"], "severity": sev, "level": level, "meaning": meaning, "area": area, "title": o["title"],
            "found": _show(found, unit), "required": _show(need, unit), "unit": unit, "gap": gap,
            "clause": clause, "clause_title": req.get("title", ""), "why": why_all[:3], "fix": fix, "marks": marks}
