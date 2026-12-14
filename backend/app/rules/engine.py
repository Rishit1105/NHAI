"""PRAMAAN validation engine.

Deterministic, explainable rules over the extracted evidence graph. Every observation carries:
  - the evidence (document, page/sheet-cell, table, row text, extracted value)
  - the expected value / requirement and the code clause relied upon
  - severity (Critical / Major / Minor / Advisory) and a suggested compliance action
  - status 'pending_review' — machine-generated, to be accepted/modified/rejected by the officer.
Observation text is composed only from extracted values (no free-text generation), so nothing is
asserted that is not supported by the source documents or the cited reference.
"""
from __future__ import annotations

import hashlib
import math
from collections import Counter
from dataclasses import dataclass, field
from typing import Callable

from ..ingest.chainage import fmt_ch
from .codes import cite

AREAS = {
    "extraction": "i. Automated information extraction",
    "technical": "ii. Technical validation (IRC / MoRTH)",
    "schedule": "iii. Technical schedule validation",
    "completeness": "iv. Completeness & consistency",
    "cost": "iv. Quantity & cost consistency",
}
SEV_ORDER = {"Critical": 0, "Major": 1, "Minor": 2, "Advisory": 3}


@dataclass
class Rule:
    id: str
    title: str
    area: str
    fn: Callable
    clause: str
    description: str


RULES: list[Rule] = []


def rule(rid, title, area, clause, description):
    def deco(fn):
        RULES.append(Rule(rid, title, area, fn, clause, description))
        return fn
    return deco


@dataclass
class Ctx:
    d: dict                                  # extracted data by doc role
    obs: list = field(default_factory=list)
    checks: Counter = field(default_factory=Counter)   # rule_id -> number of atomic checks executed
    passed: Counter = field(default_factory=Counter)

    def get(self, *path, default=None):
        cur = self.d
        for p in path:
            if isinstance(cur, dict) and p in cur:
                cur = cur[p]
            else:
                return default
        return cur


def _ev(e, label=None, value=None):
    if not e:
        return None
    e = dict(e)
    if label:
        e["label"] = label
    if value is not None:
        e["value"] = value
    return e


def emit(ctx: Ctx, r: Rule, severity: str, title: str, text: str, evidence: list, *, extracted=None, expected=None,
         action: str, ch_from=None, ch_to=None, confidence=0.95, clause: str | None = None, tags=None):
    key = f"{r.id}|{title}|{ch_from}|{ch_to}|{text[:80]}"
    oid = "OBS-" + hashlib.sha1(key.encode()).hexdigest()[:8].upper()
    ctx.obs.append({
        "id": oid, "rule_id": r.id, "rule_title": r.title, "area": r.area, "area_label": AREAS[r.area],
        "severity": severity, "title": title, "observation": text,
        "evidence": [e for e in evidence if e], "extracted": extracted, "expected": expected,
        "requirement": cite(clause or r.clause), "action": action,
        "ch_from": ch_from, "ch_to": ch_to if ch_to is not None else ch_from,
        "confidence": round(confidence, 2), "status": "pending_review", "machine_generated": True,
        "tags": tags or [],
    })


def check(ctx: Ctx, r: Rule, ok: bool):
    ctx.checks[r.id] += 1
    if ok:
        ctx.passed[r.id] += 1
    return ok


def km(m):
    return f"{m / 1000:.3f} km" if m is not None else "—"


def inr(v):
    if v is None:
        return "—"
    return f"₹{v / 1e7:,.2f} Cr"


# =============================================================================================
# iii. TECHNICAL SCHEDULE VALIDATION
# =============================================================================================
@rule("SCH-01", "TCS segment length arithmetic", "schedule", "SP84-2.17",
      "Stated length of every typical-cross-section segment equals (To − From).")
def r_tcs_arith(ctx, r):
    for role, label in (("schedule_b", "Schedule B §2.10"), ("tcs_schedule", "TCS Schedule")):
        for t in ctx.get(role, "tcs", default=[]):
            calc = t["to"] - t["from"]
            if t["length"] is None:
                continue
            if not check(ctx, r, abs(calc - t["length"]) <= 1):
                emit(ctx, r, "Minor", f"TCS row {t['sr']} length mismatch ({label})",
                     f"{label} row {t['sr']} ({t['tcs']}) runs from {fmt_ch(t['from'])} to {fmt_ch(t['to'])} = {calc:.0f} m, "
                     f"but the stated length is {t['length']:.0f} m.",
                     [_ev(t["ev"], "Extracted row", t["length"])], extracted=t["length"], expected=calc,
                     action="Correct the segment chainages or the stated length so that To − From equals the length.",
                     ch_from=t["from"], ch_to=t["to"])


@rule("SCH-02", "TCS chainage continuity & coverage", "schedule", "SP84-2.17",
      "Typical cross-section segments must be contiguous (no gaps/overlaps) and cover the full project extent.")
def r_tcs_cont(ctx, r):
    ext = ctx.get("schedule_b", "extent")
    for role, label in (("schedule_b", "Schedule B §2.10"), ("tcs_schedule", "TCS Schedule")):
        rows = ctx.get(role, "tcs", default=[])
        if not rows:
            continue
        for a, b in zip(rows, rows[1:]):
            gap = b["from"] - a["to"]
            if not check(ctx, r, abs(gap) < 0.5):
                kind = "gap" if gap > 0 else "overlap"
                emit(ctx, r, "Major", f"TCS {kind} between rows {a['sr']} and {b['sr']} ({label})",
                     f"Row {a['sr']} ends at {fmt_ch(a['to'])} but row {b['sr']} starts at {fmt_ch(b['from'])}: a {abs(gap):.0f} m {kind} "
                     f"in cross-section coverage.", [_ev(a["ev"]), _ev(b["ev"])], extracted=gap, expected=0,
                     action=f"Assign a typical cross-section to the {kind} stretch so that the TCS schedule is continuous.",
                     ch_from=min(a["to"], b["from"]), ch_to=max(a["to"], b["from"]))
            if a["tcs"] == b["tcs"] and a["desc"] == b["desc"]:
                check(ctx, r, False)
                emit(ctx, r, "Advisory", f"Consecutive identical TCS rows {a['sr']}–{b['sr']} ({label})",
                     f"Rows {a['sr']} and {b['sr']} are both {a['tcs']} and contiguous ({fmt_ch(a['from'])}–{fmt_ch(b['to'])}); "
                     f"they can be merged, or a missing change of section between them should be confirmed.",
                     [_ev(a["ev"]), _ev(b["ev"])], action="Merge the rows or insert the intended intermediate section.",
                     ch_from=a["from"], ch_to=b["to"], confidence=0.7)
        if ext:
            for edge, val, want in (("start", rows[0]["from"], ext["from"]), ("end", rows[-1]["to"], ext["to"])):
                if not check(ctx, r, abs(val - want) < 0.5):
                    emit(ctx, r, "Major", f"TCS {edge} chainage differs from project extent ({label})",
                         f"{label} {edge}s at {fmt_ch(val)} whereas the project extent in Schedule B is {fmt_ch(want)}.",
                         [_ev(rows[0 if edge == 'start' else -1]["ev"]), _ev(ext["ev"])], extracted=val, expected=want,
                         action="Extend/trim the TCS schedule to the declared project extent.", ch_from=min(val, want), ch_to=max(val, want))


@rule("SCH-03", "Schedule B TCS table vs stand-alone TCS Schedule", "schedule", "SCH-CONSIST",
      "Every TCS row in Schedule B must match the separately issued TCS Schedule (chainages and section type).")
def r_tcs_xdoc(ctx, r):
    a = ctx.get("schedule_b", "tcs", default=[])
    b = ctx.get("tcs_schedule", "tcs", default=[])
    if not a or not b:
        return
    bi = {(x["from"], x["to"]): x for x in b}
    for x in a:
        y = bi.get((x["from"], x["to"]))
        if y is None:
            check(ctx, r, False)
            emit(ctx, r, "Major", f"TCS row {x['sr']} not found in stand-alone TCS Schedule",
                 f"Schedule B row {x['sr']} {fmt_ch(x['from'])}–{fmt_ch(x['to'])} ({x['tcs']}) has no matching row in the TCS Schedule.",
                 [_ev(x["ev"])], action="Reconcile the two TCS listings.", ch_from=x["from"], ch_to=x["to"])
        elif not check(ctx, r, y["tcs"] == x["tcs"]):
            emit(ctx, r, "Major", f"TCS type differs at {fmt_ch(x['from'])}–{fmt_ch(x['to'])}",
                 f"Schedule B assigns {x['tcs']} but the TCS Schedule assigns {y['tcs']} to the same stretch.",
                 [_ev(x["ev"]), _ev(y["ev"])], extracted=x["tcs"], expected=y["tcs"],
                 action="Adopt one cross-section type and correct the other document.", ch_from=x["from"], ch_to=x["to"])
    if len(a) != len(b):
        check(ctx, r, False)
        emit(ctx, r, "Minor", "TCS listings have different row counts",
             f"Schedule B lists {len(a)} TCS rows while the TCS Schedule lists {len(b)}.", [_ev(a[0]["ev"]), _ev(b[0]["ev"])],
             action="Reconcile the listings row by row.")


def _side_label(x):
    return "LHS" if x["lhs"] and not x["rhs"] else ("RHS" if x["rhs"] and not x["lhs"] else "BHS")


@rule("SCH-04", "Service / slip / connecting road arithmetic", "schedule", "SCH-B-2.8",
      "For every side-road row: side length ≈ (To − From); Total = LHS + RHS; paved width within plausible range.")
def r_side_arith(ctx, r):
    for key, label in (("service_roads", "Service road"), ("slip_roads", "Slip road"), ("connecting_roads", "Connecting road"),
                       ("separators", "Separator")):
        for x in ctx.get("schedule_b", key, default=[]):
            span = x["to"] - x["from"]
            for side in ("lhs", "rhs"):
                v = x[side]
                if v is None:
                    continue
                if not check(ctx, r, abs(v - span) <= max(5, 0.02 * span)):
                    sev = "Major" if abs(v - span) > 0.1 * span else "Minor"
                    emit(ctx, r, sev, f"{label} {x['sr']}: {side.upper()} length ≠ chainage span",
                         f"{label} row {x['sr']} is listed from {fmt_ch(x['from'])} to {fmt_ch(x['to'])} ({span:.0f} m) but its "
                         f"{side.upper()} length is {v:.0f} m (difference {v - span:+.0f} m).",
                         [_ev(x["ev"], f"{side.upper()} length", v)], extracted=v, expected=span,
                         action="Correct the start/end chainage or the length; verify against the plan & profile.",
                         ch_from=x["from"], ch_to=x["to"], tags=[key])
            if x["total"] is not None:
                calc = (x["lhs"] or 0) + (x["rhs"] or 0)
                if calc and not check(ctx, r, abs(calc - x["total"]) <= 1):
                    emit(ctx, r, "Minor", f"{label} {x['sr']}: row total ≠ LHS + RHS",
                         f"{label} row {x['sr']} states a total of {x['total']:.0f} m, but LHS + RHS = {calc:.0f} m.",
                         [_ev(x["ev"], "Total", x["total"])], extracted=x["total"], expected=calc,
                         action="Correct the row total.", ch_from=x["from"], ch_to=x["to"], tags=[key])
            w = x["width"]
            if w is not None and key != "separators" and not check(ctx, r, 3.0 <= w <= 12.0):
                emit(ctx, r, "Major", f"{label} {x['sr']}: implausible paved width ({w:g} m)",
                     f"{label} row {x['sr']} ({fmt_ch(x['from'])}–{fmt_ch(x['to'])}) gives the paved carriageway width as {w:g} m. "
                     f"This is not a valid service-road width and appears to be a length value entered in the width column; "
                     f"the associated {x['tcs'] or 'TCS'} indicates the intended width.",
                     [_ev(x["ev"], "Width", w)], extracted=w, expected="5.5 – 7.5 m (per TCS)",
                     action="Enter the paved width from the applicable TCS (e.g. 5.50 m for TCS-11B).", ch_from=x["from"], ch_to=x["to"],
                     tags=[key])


@rule("SCH-05", "Side-road table totals", "schedule", "SCH-B-2.8",
      "Sum of row totals equals the stated table total.")
def r_side_totals(ctx, r):
    st = ctx.get("schedule_b", "stated_totals", default={})
    for key, label in (("service_roads", "Service roads"), ("slip_roads", "Slip roads"), ("separators", "Separators")):
        rows = ctx.get("schedule_b", key, default=[])
        if key not in st or not rows:
            continue
        calc = sum((x["total"] or 0) for x in rows)
        stated = st[key]["value"]
        if not check(ctx, r, abs(calc - stated) <= 1):
            emit(ctx, r, "Minor", f"{label}: stated table total ≠ sum of rows",
                 f"The {label.lower()} table states a total of {stated:.0f} m; the sum of the row totals is {calc:.0f} m "
                 f"(difference {stated - calc:+.0f} m).", [_ev(st[key]["ev"], "Stated total", stated)], extracted=stated, expected=calc,
                 action="Recompute the table total after correcting row errors.")


def _tcs_at(tcs, a, b):
    return [t for t in tcs if t["from"] < b - 1 and t["to"] > a + 1]


@rule("SCH-06", "Side roads vs typical cross-sections", "schedule", "SCH-CONSIST",
      "Each service/slip/connecting road must lie on a TCS segment of the same type and chainage range.")
def r_side_vs_tcs(ctx, r):
    tcs = ctx.get("schedule_b", "tcs", default=[])
    if not tcs:
        return
    for key, label in (("service_roads", "Service road"), ("slip_roads", "Slip road"), ("connecting_roads", "Connecting road")):
        for x in ctx.get("schedule_b", key, default=[]):
            if not x["tcs"]:
                continue
            fam = x["tcs"].rstrip("ABCD") if x["tcs"].startswith("TCS-13") else x["tcs"]
            same = [t for t in tcs if t["tcs"].startswith(fam)]
            exact = [t for t in same if abs(t["from"] - x["from"]) < 1 and abs(t["to"] - x["to"]) < 1]
            if check(ctx, r, bool(exact)):
                continue
            near = sorted(same, key=lambda t: abs(t["from"] - x["from"]) + abs(t["to"] - x["to"]))
            if near and abs(near[0]["from"] - x["from"]) + abs(near[0]["to"] - x["to"]) < 2000:
                t = near[0]
                emit(ctx, r, "Major", f"{label} {x['sr']} chainage differs from its {t['tcs']} segment",
                     f"{label} row {x['sr']} ({x['tcs']}) is listed as {fmt_ch(x['from'])}–{fmt_ch(x['to'])}, but the corresponding "
                     f"{t['tcs']} segment in the TCS table (row {t['sr']}) is {fmt_ch(t['from'])}–{fmt_ch(t['to'])}.",
                     [_ev(x["ev"], label), _ev(t["ev"], "TCS row")], extracted=[x["from"], x["to"]], expected=[t["from"], t["to"]],
                     action="Align the side-road chainages with the TCS schedule (or revise the TCS).",
                     ch_from=min(x["from"], t["from"]), ch_to=max(x["to"], t["to"]), tags=[key])
            else:
                emit(ctx, r, "Major", f"{label} {x['sr']} has no matching {x['tcs']} segment",
                     f"{label} row {x['sr']} references {x['tcs']} for {fmt_ch(x['from'])}–{fmt_ch(x['to'])}, but no {x['tcs']} segment "
                     f"exists in the TCS table near this stretch.", [_ev(x["ev"])],
                     action="Add the cross-section to the TCS table or correct the reference.", ch_from=x["from"], ch_to=x["to"], tags=[key])
    # reverse: TCS segments that imply a service road with no entry in the service road table
    sr = ctx.get("schedule_b", "service_roads", default=[])
    for t in tcs:
        if t["tcs"] in ("TCS-10", "TCS-11A", "TCS-11B", "TCS-7B"):
            hit = [x for x in sr if x["from"] < t["to"] - 1 and x["to"] > t["from"] + 1]
            if not check(ctx, r, bool(hit)):
                emit(ctx, r, "Major", f"Service road missing for {t['tcs']} at {fmt_ch(t['from'])}–{fmt_ch(t['to'])}",
                     f"TCS row {t['sr']} assigns {t['tcs']} ({t['desc']}) to {fmt_ch(t['from'])}–{fmt_ch(t['to'])} "
                     f"({t['to'] - t['from']:.0f} m), but Schedule B §2.8.2 lists no service road on this stretch.",
                     [_ev(t["ev"], "TCS row")], extracted="no service road row", expected=f"service road per {t['tcs']}",
                     action="Add the service road to Schedule B §2.8.2 (length, side, width) or revise the TCS.",
                     ch_from=t["from"], ch_to=t["to"], tags=["service_roads"])


@rule("SCH-07", "Separators vs service roads", "schedule", "SCH-CONSIST",
      "Every separator stretch must coincide with a service road on the same side(s).")
def r_sep(ctx, r):
    sr = ctx.get("schedule_b", "service_roads", default=[])
    for s in ctx.get("schedule_b", "separators", default=[]):
        m = [x for x in sr if abs(x["from"] - s["from"]) < 1 and abs(x["to"] - s["to"]) < 1]
        if not m:
            check(ctx, r, False)
            emit(ctx, r, "Major", f"Separator {s['sr']} has no matching service road",
                 f"A {_side_label(s)} separator is specified for {fmt_ch(s['from'])}–{fmt_ch(s['to'])} ({s['tcs']}), but the service "
                 f"road table (§2.8.2) has no service road for this stretch.", [_ev(s["ev"], "Separator")],
                 action="Add the corresponding service road or delete the separator.", ch_from=s["from"], ch_to=s["to"], tags=["separators"])
            continue
        x = m[0]
        if not check(ctx, r, _side_label(x) == _side_label(s)):
            emit(ctx, r, "Minor", f"Separator {s['sr']} side differs from service road {x['sr']}",
                 f"For {fmt_ch(s['from'])}–{fmt_ch(s['to'])} the separator is provided on {_side_label(s)} "
                 f"(LHS {s['lhs'] or 0:.0f} m, RHS {s['rhs'] or 0:.0f} m) but the service road is only on {_side_label(x)} "
                 f"(LHS {x['lhs'] or 0:.0f} m, RHS {x['rhs'] or 0:.0f} m).", [_ev(s["ev"], "Separator"), _ev(x["ev"], "Service road")],
                 extracted=_side_label(s), expected=_side_label(x),
                 action="Confirm on which side(s) the service road exists and correct either table.", ch_from=s["from"], ch_to=s["to"],
                 tags=["separators"])


@rule("SCH-08", "Grade-separated structures within approach sections", "schedule", "SCH-CONSIST",
      "VUP/LVUP must fall within an RS-wall approach TCS (TCS-8/9/13); flyovers within their TCS-13 stretch; spans add up.")
def r_struct_tcs(ctx, r):
    tcs = ctx.get("schedule_b", "tcs", default=[])
    for kind in ("vup", "lvup"):
        for s in ctx.get("schedule_b", kind, default=[]):
            here = _tcs_at(tcs, s["ch"] - 1, s["ch"] + 1)
            ok = any(t["tcs"].startswith(("TCS-8", "TCS-9", "TCS-13")) for t in here)
            if not check(ctx, r, ok):
                emit(ctx, r, "Major", f"{s['kind']} at {fmt_ch(s['ch'])} not on an approach cross-section",
                     f"{s['kind']} {s['sr']} at {fmt_ch(s['ch'])} falls on " +
                     (", ".join(f"{t['tcs']} ({fmt_ch(t['from'])}–{fmt_ch(t['to'])})" for t in here) or "no TCS segment") +
                     "; an underpass requires an RS-wall approach section (TCS-8x/9x).",
                     [_ev(s["ev"], kind.upper())] + [_ev(t["ev"], "TCS row") for t in here],
                     action="Shift the structure chainage or revise the TCS to provide approach sections.", ch_from=s["ch"])
    for f in ctx.get("schedule_b", "flyovers", default=[]):
        if f["stated_length"] is not None and not check(ctx, r, abs(f["span_sum"] - f["stated_length"]) < 0.5):
            emit(ctx, r, "Minor", f"Flyover at {fmt_ch(f['ch'])}: span arrangement ≠ stated length",
                 f"Span arrangement sums to {f['span_sum']:.1f} m but the stated total length is {f['stated_length']:.1f} m.",
                 [_ev(f["ev"])], extracted=f["stated_length"], expected=f["span_sum"], action="Correct the span arrangement or length.",
                 ch_from=f["ch"])
        seg = [t for t in tcs if t["tcs"] == f["tcs"]]
        ok = any(t["from"] <= f["ch"] <= t["to"] for t in seg)
        if not check(ctx, r, ok) and seg:
            emit(ctx, r, "Major", f"Flyover at {fmt_ch(f['ch'])} outside its {f['tcs']} stretch",
                 f"The flyover chainage {fmt_ch(f['ch'])} is not within the {f['tcs']} segment(s) " +
                 ", ".join(f"{fmt_ch(t['from'])}–{fmt_ch(t['to'])}" for t in seg) + ".",
                 [_ev(f["ev"])] + [_ev(t["ev"]) for t in seg], action="Reconcile flyover chainage and TCS stretch.", ch_from=f["ch"])


@rule("SCH-09", "Rigid-pavement stretches across clauses", "schedule", "SCH-B-5.3.1",
      "Rigid main-carriageway stretches in Cl. 5.3.1, Cl. 5.4 and the TCS-13 sections must coincide.")
def r_rigid(ctx, r):
    rig = ctx.get("schedule_b", "rigid_stretches", default=[])
    rec = [x for x in ctx.get("schedule_b", "reconstruction", default=[]) if x["type"] == "Rigid"]
    tcs = [t for t in ctx.get("schedule_b", "tcs", default=[]) if t["tcs"].startswith("TCS-13")]
    for x in rig:
        cands = [t for t in tcs if t["from"] < x["to"] and t["to"] > x["from"]]
        for t in cands:
            if not check(ctx, r, abs(t["from"] - x["from"]) < 1 and abs(t["to"] - x["to"]) < 1):
                emit(ctx, r, "Major", f"Rigid pavement stretch {fmt_ch(x['from'])}–{fmt_ch(x['to'])} ≠ {t['tcs']} extent",
                     f"Cl. 5.3.1 specifies rigid main-carriageway pavement ({x['side']}) from {fmt_ch(x['from'])} to {fmt_ch(x['to'])}, "
                     f"but the {t['tcs']} section it relates to runs {fmt_ch(t['from'])}–{fmt_ch(t['to'])} "
                     f"({abs(t['from'] - x['from']):.0f} m difference at the start).", [_ev(x["ev"]), _ev(t["ev"], "TCS row")],
                     extracted=[x["from"], x["to"]], expected=[t["from"], t["to"]],
                     action="Fix the rigid-pavement chainage so the pavement type matches the flyover/at-grade cross-section.",
                     ch_from=min(x["from"], t["from"]), ch_to=max(x["to"], t["to"]))
        rr = [y for y in rec if y["from"] < x["to"] and y["to"] > x["from"]]
        for y in rr:
            check(ctx, r, abs(y["from"] - x["from"]) < 1 and abs(y["to"] - x["to"]) < 1)


@rule("SCH-10", "Reconstruction scope vs deficiency / realignment / bypass stretches", "schedule", "SCH-CONSIST",
      "Breaks in the reconstruction list (Cl. 5.4) should coincide with improved/realigned/bypass stretches.")
def r_recon(ctx, r):
    rec = sorted(ctx.get("schedule_b", "reconstruction", default=[]), key=lambda x: x["from"])
    marks = [(d["from"], d["to"], "deficiency", d) for d in ctx.get("schedule_b", "deficiencies", default=[])]
    marks += [(d["from"], d["to"], "realignment", d) for d in ctx.get("schedule_b", "realignments", default=[])]
    marks += [(d["from"], d["to"], f"{d['name']} bypass", d) for d in ctx.get("schedule_b", "bypasses", default=[])]
    for a, b in zip(rec, rec[1:]):
        if b["from"] - a["to"] < 1:
            continue
        gap = (a["to"], b["from"])
        best = min(marks, key=lambda m: abs(m[0] - gap[0]) + abs(m[1] - gap[1]), default=None)
        if not best:
            continue
        if best[0] > gap[1] + 500 or best[1] < gap[0] - 500:
            continue  # nothing related nearby: SCH-02 already reports an unexplained gap
        d0, d1 = best[0] - gap[0], best[1] - gap[1]
        if not check(ctx, r, abs(d0) < 1 and abs(d1) < 1):
            emit(ctx, r, "Minor", f"Reconstruction break {fmt_ch(gap[0])}–{fmt_ch(gap[1])} ≠ {best[2]} extent",
                 f"The reconstruction list (Cl. 5.4) leaves {fmt_ch(gap[0])}–{fmt_ch(gap[1])} uncovered, which corresponds to the "
                 f"{best[2]} stretch {fmt_ch(best[0])}–{fmt_ch(best[1])}; the ends differ by {d0:+.0f} m / {d1:+.0f} m.",
                 [_ev(a["ev"]), _ev(b["ev"]), _ev(best[3]["ev"], best[2])], extracted=list(gap), expected=[best[0], best[1]],
                 action="Make the pavement scope chainages consistent with the geometric improvement stretches.",
                 ch_from=min(gap[0], best[0]), ch_to=max(gap[1], best[1]))
    for key, label in (("realignments", "Realignment"), ("bypasses", "Bypass")):
        for x in ctx.get("schedule_b", key, default=[]):
            calc = (x["to"] - x["from"]) / 1000
            if x["length_km"] and not check(ctx, r, abs(calc - x["length_km"]) < 0.005):
                emit(ctx, r, "Minor", f"{label} length mismatch", f"{label} {fmt_ch(x['from'])}–{fmt_ch(x['to'])} = {calc:.3f} km, stated {x['length_km']} km.",
                     [_ev(x["ev"])], action="Correct length.", ch_from=x["from"], ch_to=x["to"])


# =============================================================================================
# iv. COMPLETENESS & CONSISTENCY
# =============================================================================================
@rule("CON-01", "Structure inventory: DPR vs Schedule B", "completeness", "SCH-CONSIST",
      "Structure counts in the DPR key-features table must match the itemised lists in Schedule B.")
def r_counts(ctx, r):
    kf = ctx.get("dpr_main", "key_features", default={})
    b = ctx.get("schedule_b", default={})
    if not kf or not b:
        return
    minor = len(b.get("recon_bridges", [])) + len(b.get("new_minor_bridges", []))
    box = len(b.get("new_box_culverts", [])) + len([c for c in b.get("recon_culverts", []) if c["kind"] == "Box"])
    pairs = [("major_bridges", "Major bridges", len(b.get("new_major_bridges", [])), "§7.3.2A"),
             ("minor_bridges", "Minor bridges", minor, "§7.3.1 + §7.3.2B"),
             ("vup", "VUPs", len(b.get("vup", [])), "§2.9.2"), ("lvup", "LVUPs", len(b.get("lvup", [])), "§2.9.3"),
             ("pup", "PUPs", len(b.get("pup", [])), "§2.9.5"), ("flyovers", "Flyovers", len(b.get("flyovers", [])), "§2.9.8"),
             ("box_culverts", "Box culverts", box, "§7.2.5 + §7.2.8"), ("pipe_culverts", "Pipe culverts", len(b.get("new_pipe_culverts", [])), "§7.2.2")]
    for key, label, sched, where in pairs:
        if key not in kf:
            continue
        dv = kf[key]["value"]
        if not check(ctx, r, dv == sched):
            lists = {"box_culverts": b.get("new_box_culverts", []) + b.get("recon_culverts", []),
                     "minor_bridges": b.get("recon_bridges", []) + b.get("new_minor_bridges", [])}.get(key, [])
            emit(ctx, r, "Major", f"{label}: DPR states {dv:.0f}, Schedule B lists {sched}",
                 f"The DPR key-features table (Table 6-2) gives {dv:.0f} {label.lower()}, while Schedule B {where} itemises {sched}. "
                 f"The difference of {dv - sched:+.0f} must be explained (e.g. structures retained, canal syphons, or omissions).",
                 [_ev(kf[key]["ev"], "DPR count", dv)] + ([_ev(lists[0]["ev"], "Schedule B list (first row)")] if lists else []),
                 extracted=dv, expected=sched, action=f"Reconcile the {label.lower()} inventory between the DPR and Schedule B.")


@rule("CON-02", "Schedule A structure totals vs itemised lists", "completeness", "SCH-CONSIST",
      "Totals table (Annex-I §10) must equal the number of structures itemised in §4, §8 and §9.")
def r_sch_a_totals(ctx, r):
    a = ctx.get("schedule_a", default={})
    tot = a.get("structure_totals", {})
    if not tot:
        return
    cv = a.get("culverts", [])
    counts = {"minor_bridges": len(a.get("minor_bridges", [])), "major_bridges": len(a.get("major_bridges", [])),
              "box_culverts": sum(1 for c in cv if c["kind"] == "Box"),
              "pipe_culverts": sum(1 for c in cv if c["kind"] == "Pipe"),
              "canal_syphon": sum(1 for c in cv if c["syphon"])}
    labels = {"minor_bridges": "Minor bridges", "major_bridges": "Major bridges", "box_culverts": "Box culverts",
              "pipe_culverts": "Pipe culverts", "canal_syphon": "Canal syphons"}
    for k, n in counts.items():
        if k not in tot:
            continue
        stated = tot[k]["value"]
        if not check(ctx, r, stated == n):
            first = (a.get("minor_bridges") if k == "minor_bridges" else cv)
            emit(ctx, r, "Minor", f"Schedule A: {labels[k]} total {stated:.0f} ≠ {n} itemised",
                 f"Schedule A Annex-I §10 states {stated:.0f} {labels[k].lower()}, but {n} are itemised in the corresponding list.",
                 [_ev(tot[k]["ev"], "Stated total", stated)] + ([_ev(first[-1]["ev"], "Last itemised row")] if first else []),
                 extracted=stated, expected=n, action="Correct the totals table or the itemised list.")


@rule("CON-03", "Project length & extent across documents", "completeness", "SCH-CONSIST",
      "Design length/extent must agree between Schedule B, TCS, DPR and the design alignment.")
def r_length(ctx, r):
    ext = ctx.get("schedule_b", "extent")
    al = ctx.get("alignment_kml")
    kf = ctx.get("dpr_main", "key_features", default={})
    lc = ctx.get("dpr_main", "lane_config")
    if not ext:
        return
    L = (ext["to"] - ext["from"]) / 1000
    if al and al.get("end"):
        if not check(ctx, r, abs(al["end"] - ext["to"]) < 0.5):
            emit(ctx, r, "Minor", f"Design alignment ends at {fmt_ch(al['end'])}, schedules at {fmt_ch(ext['to'])}",
                 f"The design alignment (KMZ, chainage labels) terminates at {fmt_ch(al['end'])} whereas Schedule B/TCS adopt "
                 f"{fmt_ch(ext['to'])} as the project end ({ext['to'] - al['end']:.0f} m beyond the alignment).",
                 [_ev(ext["ev"], "Schedule B extent"), {"doc": "alignment_kml", "doc_title": al["file"], "file": al["file"], "page": None,
                                                        "table": "Alignment chainage labels", "row_text": f"last label {fmt_ch(al['end'])}", "boxes": []}]
                 + ([_ev(lc["ev"], "DPR Table 6-3")] if lc else []),
                 extracted=ext["to"], expected=al["end"], action="Adopt a single end chainage across the alignment, schedules and DPR.",
                 ch_from=al["end"], ch_to=ext["to"])
    if "road_length" in kf:
        v = kf["road_length"]["value"]
        if not check(ctx, r, abs(v - L) < 0.0005):
            emit(ctx, r, "Advisory", f"Road length {v} km (DPR) vs {L:.3f} km (Schedule B extent)",
                 f"DPR Table 6-2 states the road length as {v} km, while Schedule B's extent {fmt_ch(ext['from'])}–{fmt_ch(ext['to'])} gives {L:.3f} km.",
                 [_ev(kf["road_length"]["ev"]), _ev(ext["ev"])], extracted=v, expected=round(L, 3),
                 action="Quote one design length consistently.")
    sa = ctx.get("schedule_a", "length_km")
    if sa:
        check(ctx, r, True)  # existing-chainage length recorded for audit (different datum)


@rule("CON-04", "Schedule A chainage tables arithmetic & continuity", "completeness", "SCH-CONSIST",
      "Land-use, carriageway and RoW tables: length = To − From, contiguous, and summing to the site length.")
def r_sch_a_tables(ctx, r):
    a = ctx.get("schedule_a", default={})
    L = a.get("length_km", {}).get("value")
    for key, label in (("land_use", "Land use"), ("carriageway", "Existing carriageway"), ("row", "Existing RoW")):
        rows = a.get(key, [])
        if not rows:
            continue
        for x in rows:
            if x["length"] is not None and not check(ctx, r, abs((x["to"] - x["from"]) - x["length"]) <= 1):
                emit(ctx, r, "Minor", f"Schedule A {label} row {x['sr']}: length ≠ To − From",
                     f"{label} row {x['sr']} {fmt_ch(x['from'])}–{fmt_ch(x['to'])} = {x['to'] - x['from']:.0f} m but stated {x['length']:.0f} m.",
                     [_ev(x["ev"])], action="Correct the row.", ch_from=x["from"], ch_to=x["to"])
        for p, q in zip(rows, rows[1:]):
            if not check(ctx, r, abs(q["from"] - p["to"]) < 0.5):
                emit(ctx, r, "Minor", f"Schedule A {label}: discontinuity at row {q['sr']}",
                     f"Row {p['sr']} ends {fmt_ch(p['to'])}, row {q['sr']} starts {fmt_ch(q['from'])}.", [_ev(p["ev"]), _ev(q["ev"])],
                     action="Make the table contiguous.", ch_from=p["to"], ch_to=q["from"])
        s = sum(x["length"] or 0 for x in rows)
        if L and not check(ctx, r, abs(s - L * 1000) <= 1):
            emit(ctx, r, "Minor", f"Schedule A {label} lengths sum to {s:.0f} m, site length {L * 1000:.0f} m",
                 f"The {label.lower()} table sums to {s:.0f} m against the declared site length of {L} km.", [_ev(rows[0]["ev"])],
                 action="Reconcile the table with the site length.")


@rule("CON-05", "Junction inventory ordering & attributes", "completeness", "SCH-CONSIST",
      "Junction chainages ascend; remarks agree with road category.")
def r_junctions(ctx, r):
    jn = ctx.get("schedule_a", "junctions", default=[])
    for p, q in zip(jn, jn[1:]):
        if p["ch"] is None or q["ch"] is None:
            continue
        if not check(ctx, r, q["ch"] >= p["ch"]):
            emit(ctx, r, "Minor", f"Junction {q['sr']} chainage out of sequence ({fmt_ch(q['ch'])})",
                 f"Junction {q['sr']} is listed at {fmt_ch(q['ch'])} after junction {p['sr']} at {fmt_ch(p['ch'])}; the inventory is otherwise "
                 f"in ascending chainage, indicating a probable typing error in the chainage.", [_ev(q["ev"]), _ev(p["ev"])],
                 action="Verify the junction chainage against the plan & profile and junction schedule.", ch_from=q["ch"])
    for j in jn:
        t = j["text"]
        if " SH " in f" {t} " and t.strip().endswith(" NH") and not check(ctx, r, False):
            emit(ctx, r, "Advisory", f"Junction {j['sr']}: road category SH but remark 'NH'",
                 f"Junction {j['sr']} at {fmt_ch(j['ch'])} records the crossing roads as SH/SH but the remark column reads 'NH'.",
                 [_ev(j["ev"])], action="Confirm the category of the intersecting road.", ch_from=j["ch"], confidence=0.75)


@rule("CON-06", "Existing structure particulars: Schedule A vs Schedule B", "completeness", "SCH-CONSIST",
      "Existing bridges referenced in Schedule B must match the Schedule A inventory (chainage & span).")
def r_existing(ctx, r):
    from .. import chaineq
    a_mb = ctx.get("schedule_a", "minor_bridges", default=[])
    pts = chaineq.anchors(ctx.d)["anchors"]
    # Schedule A gives existing chainage, Schedule B design chainage: compare them through the DPR's own chainage equation
    conv = lambda y: (chaineq.to_design(y["ch"], pts) if len(pts) >= 2 else None)  # noqa: E731
    for x in ctx.get("schedule_b", "recon_bridges", default=[]):
        if "Existing" not in x["ev"]["row_text"]:
            continue
        at = {id(y): (conv(y) if conv(y) is not None else y["ch"]) for y in a_mb}
        near = min(a_mb, key=lambda y: min(abs(at[id(y)] - x["ch"]), abs(y["ch"] - x["ch"])), default=None)
        if not near:
            continue
        gap = min(abs(at[id(near)] - x["ch"]), abs(near["ch"] - x["ch"]))
        if gap > chaineq.NEAR:
            continue
        same = (near["total_span"] or 0) == (x["total_length"] or 0)
        if not check(ctx, r, same):
            emit(ctx, r, "Major", f"Existing bridge near {fmt_ch(x['ch'])}: particulars differ between Schedules A and B",
                 f"Schedule B lists an existing bridge at Ch. {fmt_ch(x['ch'])} with span arrangement "
                 f"{' + '.join(f'{n}×{s:g}' for n, s in x['spans'])} m ({x['total_length']:g} m), whereas Schedule A records the existing "
                 f"minor bridge at existing Ch. {fmt_ch(near['ch'])}"
                 + (f" (Ch. {fmt_ch(round(at[id(near)]))} by the DPR's chainage equation)" if abs(at[id(near)] - near["ch"]) >= 1 else "")
                 + f" as {' + '.join(f'{n}×{s:g}' for n, s in near['spans'])} m ({near['total_span']:g} m).",
                 [_ev(x["ev"], "Schedule B"), _ev(near["ev"], "Schedule A")], extracted=x["total_length"], expected=near["total_span"],
                 action="Verify the existing structure in the inventory/condition survey and correct the schedule in error.",
                 ch_from=x["ch"])


@rule("CON-07", "Reduced design speed declared in Schedule B", "completeness", "SCH-B-2.3",
      "Every alignment stretch designed below the ruling speed must be declared in Schedule B Cl. 2.3.1 / Schedule D.")
def r_speed_decl(ctx, r):
    hcr = ctx.get("curve_report", "hcr", default=[])
    defs = ctx.get("schedule_b", "deficiencies", default=[])
    marks = defs + ctx.get("schedule_b", "realignments", default=[]) + ctx.get("schedule_b", "bypasses", default=[])
    if not hcr or not defs:
        return
    runs, cur = [], None
    for h in hcr:
        if h["speed"] is not None and h["speed"] < 100 and h["start"] is not None:
            if cur and h["start"] - cur[1] < 1:
                cur[1] = h["end"]
                cur[2].append(h)
            else:
                if cur:
                    runs.append(cur)
                cur = [h["start"], h["end"], [h]]
        elif cur:
            runs.append(cur)
            cur = None
    if cur:
        runs.append(cur)
    for a, b, items in runs:
        covered = sum(max(0, min(b, m["to"]) - max(a, m["from"])) for m in marks)
        frac = covered / max(1, b - a)
        if not check(ctx, r, frac > 0.8):
            sev = "Major" if (b - a) > 500 else "Minor"
            emit(ctx, r, sev, f"80 km/h design stretch {fmt_ch(a)}–{fmt_ch(b)} not declared",
                 f"The horizontal alignment report designs {fmt_ch(a)}–{fmt_ch(b)} ({b - a:.0f} m, {len(items)} elements) for "
                 f"{items[0]['speed']:.0f} km/h, below the ruling 100 km/h of Table 2.1; only {frac * 100:.0f}% of this stretch is covered by the "
                 f"deficiency / realignment / bypass stretches declared in Schedule B Cl. 2.3.", [_ev(items[0]["ev"], "First HCR element"),
                                                                                              _ev(items[-1]["ev"], "Last HCR element"),
                                                                                              _ev(defs[0]["ev"], "Schedule B Cl. 2.3.1")],
                 extracted=f"{items[0]['speed']:.0f} km/h", expected="100 km/h or declared deviation",
                 action="Either list this stretch as a deviation (Schedule B Cl. 2.3.1 / Schedule D) or redesign for 100 km/h.",
                 ch_from=a, ch_to=b, clause="SP84-T2.1")


@rule("CON-08", "Cross-document parameter matrix", "completeness", "SCH-CONSIST",
      "A parameter stated in two or more documents (design speed, toll plazas and others no other rule compares) has one value in all of them.")
def r_matrix(ctx, r):
    from ..consistency import SHORT, build_matrix, describe
    m = build_matrix(ctx.d)
    for row in m["rows"]:
        if row["covered_by"] or row["status"] not in ("agree", "conflict"):
            continue     # another rule raises these conflicts, or fewer than two documents state the value
        if check(ctx, r, row["status"] == "agree"):
            continue
        cells = row["cells"]
        odd = ", ".join(SHORT[c] for c in row["odd"])
        emit(ctx, r, "Major", f"{row['label']} differs across documents ({odd})",
             f"{row['label']} is stated in {len(cells)} documents with different values: {describe(row)}.",
             [_ev(c["ev"][0], SHORT[k], c["value"]) for k, c in cells.items() if c["ev"]],
             extracted={SHORT[k]: c["value"] for k, c in cells.items()}, expected="one value in every document",
             action=f"Confirm the correct {row['label'].lower()} and correct {odd}.", tags=[f"matrix:{row['key']}"])


# =============================================================================================
# ii. TECHNICAL VALIDATION
# =============================================================================================
def _in_marks(ctx, a, b):
    marks = ctx.get("schedule_b", "deficiencies", default=[]) + ctx.get("schedule_b", "realignments", default=[]) + \
        ctx.get("schedule_b", "bypasses", default=[])
    return any(m["from"] - 50 <= a and b <= m["to"] + 50 for m in marks)


@rule("TEC-01", "Horizontal curve radius (Table 2.6)", "technical", "SP84-T2.6",
      "Radius ≥ 400 m desirable; ≥ 250 m absolute where declared in Schedule B.")
def r_radius(ctx, r):
    for h in ctx.get("curve_report", "hcr", default=[]):
        R = h["radius"]
        if R is None or h["type"] == "Line" or R > 20000:
            continue
        if R < 250:
            check(ctx, r, False)
            emit(ctx, r, "Critical", f"Radius {R:g} m below absolute minimum at {fmt_ch(h['start'])}",
                 f"HCR element {h['sr']} ({fmt_ch(h['start'])}–{fmt_ch(h['end'])}, {h['type']}) has a radius of {R:g} m, below the absolute "
                 f"minimum of 250 m for plain/rolling terrain.", [_ev(h["ev"], "Radius", R)], extracted=R, expected="≥ 250 m (abs.), ≥ 400 m (des.)",
                 action="Re-design the curve or obtain approval for a site-specific deviation with speed restriction and safety measures.",
                 ch_from=h["start"], ch_to=h["end"])
        elif R < 400:
            declared = _in_marks(ctx, h["start"], h["end"])
            check(ctx, r, declared)
            emit(ctx, r, "Advisory" if declared else "Major",
                 f"Radius {R:g} m below desirable minimum at {fmt_ch(h['start'])}" + ("" if declared else " (undeclared)"),
                 f"HCR element {h['sr']} ({fmt_ch(h['start'])}–{fmt_ch(h['end'])}) has R = {R:g} m: above the 250 m absolute minimum but below "
                 f"the 400 m desirable minimum. " + ("It lies within a stretch declared in Schedule B Cl. 2.3, so it is permissible."
                                                     if declared else "It is not within any stretch declared in Schedule B Cl. 2.3, as Table 2.6 requires."),
                 [_ev(h["ev"], "Radius", R)], extracted=R, expected="≥ 400 m, or declared stretch",
                 action="Confirm signage/speed management." if declared else "Declare the stretch in Schedule B or increase the radius to ≥ 400 m.",
                 ch_from=h["start"], ch_to=h["end"], confidence=0.9)
        else:
            check(ctx, r, True)


@rule("TEC-02", "Superelevation limits (Cl. 2.9.3)", "technical", "SP84-2.9.3",
      "e ≤ 7%; e ≤ 5% where radius exceeds the desirable minimum.")
def r_super(ctx, r):
    for h in ctx.get("curve_report", "hcr", default=[]):
        e, R = h["e"], h["radius"]
        if e is None or R is None:
            continue
        if e > 7.0001:
            check(ctx, r, False)
            emit(ctx, r, "Major", f"Superelevation {e:g}% exceeds 7% at {fmt_ch(h['start'])}",
                 f"HCR element {h['sr']} (R = {R:g} m) adopts e = {e:g}%, above the 7% maximum.", [_ev(h["ev"], "e", e)], extracted=e, expected="≤ 7%",
                 action="Limit superelevation to 7% and re-check radius/speed.", ch_from=h["start"], ch_to=h["end"])
        elif R > 400 and e > 5.0001:
            check(ctx, r, False)
            emit(ctx, r, "Minor", f"Superelevation {e:g}% on R = {R:g} m (> desirable) at {fmt_ch(h['start'])}",
                 f"For radii above the desirable minimum (400 m) Cl. 2.9.3 limits superelevation to 5%; element {h['sr']} uses {e:g}%.",
                 [_ev(h["ev"], "e", e)], extracted=e, expected="≤ 5%", action="Reduce superelevation to 5%.", ch_from=h["start"], ch_to=h["end"])
        else:
            check(ctx, r, True)


@rule("TEC-03", "Radius adequate for design speed", "technical", "IRC73-R",
      "R ≥ V² / (127 (e + f)), f = 0.15.")
def r_speed_radius(ctx, r):
    for h in ctx.get("curve_report", "hcr", default=[]):
        R, V, e = h["radius"], h["speed"], h["e"]
        if None in (R, V, e) or R > 20000:
            continue
        need = V * V / (127 * (e / 100 + 0.15))
        if not check(ctx, r, R + 0.5 >= need):
            emit(ctx, r, "Major", f"R = {R:g} m insufficient for {V:.0f} km/h at {fmt_ch(h['start'])}",
                 f"With e = {e:g}% and f = 0.15, {V:.0f} km/h needs R ≥ {need:.0f} m; element {h['sr']} has {R:g} m.",
                 [_ev(h["ev"], "Radius", R)], extracted=R, expected=round(need), action="Increase radius or reduce the design speed with declaration.",
                 ch_from=h["start"], ch_to=h["end"])


@rule("TEC-04", "Transition curves (Cl. 2.9.2)", "technical", "SP84-2.9.2",
      "Circular curves flanked by spirals; spiral length ≥ IRC:73 centrifugal-acceleration criterion.")
def r_transition(ctx, r):
    hcr = ctx.get("curve_report", "hcr", default=[])
    for i, h in enumerate(hcr):
        R, V = h["radius"], h["speed"]
        if R is None or h["type"] == "Line":
            continue
        if h["type"] == "Curve" and R <= 4000:
            check(ctx, r, False)
            emit(ctx, r, "Minor" if R < 1000 else "Advisory", f"Circular curve without transitions at {fmt_ch(h['start'])} (R = {R:g} m)",
                 f"Element {h['sr']} is a simple circular curve of radius {R:g} m; Cl. 2.9.2 requires spiral transitions at both ends.",
                 [_ev(h["ev"])], action="Introduce spiral transitions.", ch_from=h["start"], ch_to=h["end"])
            continue
        if h["type"] == "Spiral-Curve-Spiral" and V and R < 4000 and i > 0:
            Ls = hcr[i - 1]["transition"] if hcr[i - 1]["type"] == "Spiral-Curve-Spiral" else None
            if Ls is None:
                continue
            C = min(0.8, max(0.5, 80 / (75 + V)))
            need = 0.0215 * V ** 3 / (C * R)
            if not check(ctx, r, Ls + 0.5 >= need):
                emit(ctx, r, "Minor", f"Short transition ({Ls:g} m) for R = {R:g} m at {fmt_ch(h['start'])}",
                     f"For {V:.0f} km/h and R = {R:g} m the rate-of-change-of-centrifugal-acceleration criterion (C = {C:.2f} m/s³) needs "
                     f"Ls ≥ {need:.0f} m; the spiral provided is {Ls:g} m.", [_ev(hcr[i - 1]["ev"], "Spiral"), _ev(h["ev"], "Curve")],
                     extracted=Ls, expected=round(need), action="Lengthen the transition.", ch_from=hcr[i - 1]["start"], ch_to=h["end"])


@rule("TEC-05", "Longitudinal gradient (Table 2.8)", "technical", "SP84-T2.8",
      "Ruling 2.5%, limiting 3.3% in plain/rolling terrain.")
def r_grade(ctx, r):
    vcr = ctx.get("curve_report", "vcr", default=[])
    for a, b in zip(vcr, vcr[1:]):
        g = a["g_out"]
        if g is None:
            continue
        G = round(abs(g) * 100, 2)
        L = (b["pvi"] or 0) - (a["pvi"] or 0)
        if G > 3.30:
            check(ctx, r, False)
            emit(ctx, r, "Major", f"Gradient {G:.2f}% exceeds limiting 3.3% ({fmt_ch(a['pvi'])}–{fmt_ch(b['pvi'])})",
                 f"Between PVIs at {fmt_ch(a['pvi'])} and {fmt_ch(b['pvi'])} ({L:.0f} m) the grade is {g * 100:+.2f}%, steeper than the limiting 3.3%.",
                 [_ev(a["ev"]), _ev(b["ev"])], extracted=round(G, 2), expected="≤ 3.3%", action="Flatten the grade.",
                 ch_from=a["pvi"], ch_to=b["pvi"])
        elif G > 2.50:
            check(ctx, r, False)
            emit(ctx, r, "Advisory", f"Limiting gradient {G:.2f}% used over {L:.0f} m at {fmt_ch(a['pvi'])}",
                 f"Grade {g * 100:+.2f}% between {fmt_ch(a['pvi'])} and {fmt_ch(b['pvi'])} exceeds the 2.5% ruling gradient (within 3.3% limiting); "
                 f"Table 2.8 permits this only in difficult situations and for short lengths.", [_ev(a["ev"]), _ev(b["ev"])],
                 extracted=round(G, 2), expected="≤ 2.5% (ruling)", action="Justify the use of limiting gradient (terrain/land constraint).",
                 ch_from=a["pvi"], ch_to=b["pvi"], confidence=0.85)
        else:
            check(ctx, r, True)


@rule("TEC-06", "Vertical curve K-values (IRC:SP:23; Schedule B Cl. 2.1 ISD)", "technical", "SP23",
      "Summit curves: K ≥ K(ISD) required by Schedule B; K ≥ K(SSD) absolute. Valley curves: K ≥ K(HSD).")
def r_kvalue(ctx, r):
    kt = ctx.get("curve_report", "k_table", default={})
    for v in ctx.get("curve_report", "vcr", default=[]):
        if v["K"] is None or v["speed"] is None or v["curve"] not in ("Crest", "Sag"):
            continue
        row = kt.get(int(v["speed"])) or kt.get(str(int(v["speed"])))
        if not row:
            continue
        if v["curve"] == "Crest":
            if v["K"] + 1e-6 < row["ssd"]:
                check(ctx, r, False)
                emit(ctx, r, "Critical", f"Crest K = {v['K']:g} below SSD requirement at {fmt_ch(v['pvi'])}",
                     f"Summit curve at PVI {fmt_ch(v['pvi'])} ({v['speed']:.0f} km/h) has K = {v['K']:g} < K(SSD) = {row['ssd']}.",
                     [_ev(v["ev"], "K", v["K"])], extracted=v["K"], expected=row["ssd"], action="Lengthen the vertical curve.", ch_from=v["pvi"])
            elif v["K"] + 1e-6 < row["isd"]:
                check(ctx, r, False)
                emit(ctx, r, "Major", f"Crest K = {v['K']:g} below ISD requirement at {fmt_ch(v['pvi'])}",
                     f"Schedule B Cl. 2.1 requires intermediate sight distance on all vertical curves; the summit curve at {fmt_ch(v['pvi'])} "
                     f"({v['speed']:.0f} km/h) has K = {v['K']:g} < K(ISD) = {row['isd']} (it satisfies only SSD).", [_ev(v["ev"], "K", v["K"])],
                     extracted=v["K"], expected=row["isd"], action="Increase curve length to achieve ISD.", ch_from=v["pvi"])
            else:
                check(ctx, r, True)
        else:
            if not check(ctx, r, v["K"] + 1e-6 >= row["hsd"]):
                emit(ctx, r, "Major", f"Valley K = {v['K']:g} below headlight criterion at {fmt_ch(v['pvi'])}",
                     f"Sag curve at {fmt_ch(v['pvi'])} has K = {v['K']:g} < K(HSD) = {row['hsd']} for {v['speed']:.0f} km/h.",
                     [_ev(v["ev"], "K", v["K"])], extracted=v["K"], expected=row["hsd"], action="Lengthen the sag curve.", ch_from=v["pvi"])
        # declared length vs K*A
        if v["A"] and v["L"]:
            calc = v["K"] * v["A"] * 100
            if not check(ctx, r, abs(calc - v["L"]) <= max(2.0, 0.02 * v["L"])):
                emit(ctx, r, "Minor", f"Vertical curve length inconsistent with K × A at {fmt_ch(v['pvi'])}",
                     f"At PVI {fmt_ch(v['pvi'])}: K = {v['K']:g}, A = {v['A'] * 100:.3f}% → L = {calc:.1f} m, but the report gives {v['L']:.1f} m.",
                     [_ev(v["ev"])], extracted=v["L"], expected=round(calc, 1), action="Re-run the profile report.", ch_from=v["pvi"])


@rule("TEC-07", "Underpass clearances (Cl. 2.10.2)", "technical", "SP84-2.10.2",
      "VUP ≥ 5.5 m × 20 m; LVUP ≥ 4.0 m × 12 m; SVUP ≥ 4.0 m × 7 m.")
def r_clear(ctx, r):
    req = {"VUP": (5.5, 20.0), "LVUP": (4.0, 12.0), "SVUP": (4.0, 7.0)}
    for kind in ("vup", "lvup"):
        for s in ctx.get("schedule_b", kind, default=[]):
            vmin, hmin = req[s["kind"]]
            ok = (s["vertical_clearance"] or 0) >= vmin and (s["clear_span"] or 0) >= hmin
            if not check(ctx, r, ok):
                emit(ctx, r, "Critical", f"{s['kind']} at {fmt_ch(s['ch'])} below minimum clearance",
                     f"{s['kind']} {s['sr']}: vertical {s['vertical_clearance']} m / clear span {s['clear_span']} m against {vmin} m / {hmin} m.",
                     [_ev(s["ev"])], extracted=[s["vertical_clearance"], s["clear_span"]], expected=[vmin, hmin],
                     action="Revise the structure to meet minimum clearances.", ch_from=s["ch"])
    sc = ctx.get("schedule_b", "underpass_clearances", default={})
    for k, (vmin, hmin) in req.items():
        if k in sc:
            check(ctx, r, sc[k]["vertical"] == vmin and sc[k]["horizontal"] == hmin)


@rule("TEC-08", "Median width deviation (Table 2.2)", "technical", "SP84-T2.2",
      "Median narrower than Table 2.2 must be a declared deviation in Schedule D.")
def r_median(ctx, r):
    m = ctx.get("schedule_b", "median_width")
    if not m:
        return
    declared = ctx.get("schedule_d", "mentions_njcb", default=False)
    if not check(ctx, r, m["value"] >= 5.0):
        emit(ctx, r, "Advisory" if declared else "Critical",
             f"Median {m['value']} m vs 5.0 m minimum (open country)" + (" — declared deviation" if declared else ""),
             f"Schedule B Cl. 1.2.1 adopts a {m['value']} m median, against the 5.0 m minimum raised median for open country in "
             f"Table 2.2. " + ("Schedule D §2 records the NJCB median as a deviation from the Manual (social/environmental constraint); confirm approval by the competent authority."
                              if declared else "No corresponding deviation is recorded in Schedule D."),
             [_ev(m["ev"], "Median width", m["value"])] + ([_ev(d["ev"]) for d in ctx.get("schedule_d", "deviations", default=[])[:2]]),
             extracted=m["value"], expected="5.0 m or approved deviation",
             action="Confirm deviation approval and provide glare screen / barrier continuity." if declared else "Record and justify the deviation.",
             confidence=0.9)


@rule("TEC-09", "Pavement design inputs", "technical", "SP84-5.4.1",
      "Design MSA ≥ projected MSA, ≥ Schedule B minimum and ≥ 20 msa; design period ≥ 15 years; CBR within Schedule B range.")
def r_pave_inputs(ctx, r):
    d = ctx.get("dpr_main", default={})
    b = ctx.get("schedule_b", default={})
    md, mc, mn = d.get("msa_design"), d.get("msa_computed"), b.get("min_msa")
    if md and mc and not check(ctx, r, md["value"] >= mc["value"]):
        emit(ctx, r, "Critical", "Design traffic below projected traffic",
             f"Pavement designed for {md['value']} MSA but projected cumulative traffic is {mc['value']} MSA.", [_ev(md["ev"]), _ev(mc["ev"])],
             extracted=md["value"], expected=f"≥ {mc['value']}", action="Redesign pavement for the projected traffic.")
    if md and mn and not check(ctx, r, md["value"] >= mn["value"]):
        emit(ctx, r, "Critical", "Design traffic below Schedule B minimum", f"{md['value']} MSA < {mn['value']} MSA (Schedule B Cl. 5.2.2).",
             [_ev(md["ev"]), _ev(mn["ev"])], action="Redesign for the contractual minimum.", clause="SCH-B-5.2")
    if md:
        check(ctx, r, md["value"] >= 20)
    if d.get("design_life"):
        check(ctx, r, d["design_life"]["value"] >= 15)
    cb, rng = d.get("cbr_design"), b.get("cbr_range")
    if cb and rng and not check(ctx, r, rng["min"] <= cb["value"] <= rng["max"]):
        emit(ctx, r, "Major", f"Design CBR {cb['value']}% outside Schedule B range", f"Schedule B requires {rng['min']}–{rng['max']}%.",
             [_ev(cb["ev"]), _ev(rng["ev"])], action="Align design CBR with Schedule B.", clause="SCH-B-5.2")


@rule("TEC-10", "Pavement crust vs Schedule B minimum", "technical", "SCH-B-5.3.1",
      "Each layer proposed in the DPR must be ≥ the minimum thickness fixed in Schedule B Cl. 5.3.1.")
def r_crust(ctx, r):
    flex = ctx.get("dpr_main", "pavement_flexible", default={})
    rig = ctx.get("dpr_main", "pavement_rigid", default={})
    mins = ctx.get("schedule_b", "pavement_min", default={})
    for layers, req, label in ((flex, mins.get("flexible", {}), "flexible"), (rig, mins.get("rigid", {}), "rigid")):
        for name, v in layers.items():
            key = name if name in req else None
            if not key or v.get("mcw") is None:
                continue
            need = req[key]["value"]
            if not check(ctx, r, v["mcw"] >= need):
                sev = "Critical" if name in ("BC", "PQC", "DBM") else "Major"
                emit(ctx, r, sev, f"{name} {v['mcw']:.0f} mm in DPR < {need:.0f} mm minimum ({label} MCW)",
                     f"DPR {('Table 6-6' if label == 'flexible' else 'Table 6-7')} proposes {v['mcw']:.0f} mm {name} for the main carriageway, "
                     f"whereas Schedule B Cl. 5.3.1 fixes a minimum of {need:.0f} mm for {label} main-carriageway pavement. The DPR crust is "
                     f"therefore thinner than the contractual minimum by {need - v['mcw']:.0f} mm, and the BOQ quantities derived from it would be understated.",
                     [_ev(v["ev"], f"DPR {name}", v["mcw"]), _ev(req[key]["ev"], f"Schedule B minimum {name}", need)],
                     extracted=v["mcw"], expected=f"≥ {need:.0f} mm",
                     action=f"Revise the pavement composition to ≥ {need:.0f} mm {name} (or amend Schedule B with justification) and update quantities/cost.")


@rule("TEC-11", "Structure classification (IRC:5)", "technical", "IRC5-101",
      "Culvert ≤ 6 m total length; minor bridge 6–60 m; major bridge > 60 m.")
def r_class(ctx, r):
    b = ctx.get("schedule_b", default={})
    a = ctx.get("schedule_a", default={})
    groups = [("Minor bridge", b.get("recon_bridges", []) + b.get("new_minor_bridges", []), "total_length", (6.0, 60.0)),
              ("Major bridge", b.get("new_major_bridges", []), "total_length", (60.0, 1e9)),
              ("Box culvert", b.get("new_box_culverts", []) + b.get("recon_culverts", []), "total_span", (0, 6.0)),
              ("Minor bridge (existing)", a.get("minor_bridges", []), "total_span", (6.0, 60.0))]
    for label, items, key, (lo, hi) in groups:
        for s in items:
            L = s.get(key)
            if L is None:
                continue
            ok = (lo < L <= hi) if label.startswith("Minor") or label.startswith("Major") else (L <= hi)
            if not check(ctx, r, ok):
                cls = "culvert" if L <= 6 else ("minor bridge" if L <= 60 else "major bridge")
                emit(ctx, r, "Minor", f"{label} at {fmt_ch(s['ch'])} ({L:g} m) classifies as {cls}",
                     f"{label} {s['sr']} at {fmt_ch(s['ch'])} has a total length of {L:g} m, which IRC:5 classifies as a {cls}.",
                     [_ev(s["ev"])], extracted=L, expected=f"{lo}–{hi} m", action="Re-classify (affects design standards and BOQ head).",
                     ch_from=s["ch"], confidence=0.85)


@rule("TEC-12", "Carriageway width build-up", "technical", "SP84-2.4",
      "Paved width = 2 × (2 lanes × 3.5 m + paved shoulder + edge strip).")
def r_width(ctx, r):
    b = ctx.get("schedule_b", default={})
    # lanes per side inferred from the open-country width, so 4-, 6- and 8-lane sections all build up
    lanes = None
    if "paved_width_open" in b:
        w = b["paved_width_open"]["value"]
        lanes = round((w / 2 - 2.0) / 3.5)
        check(ctx, r, lanes >= 2 and abs(w - 2 * (lanes * 3.5 + 1.5 + 0.5)) < 0.01)
    if "paved_width_builtup" in b:
        n = lanes or 2
        check(ctx, r, abs(b["paved_width_builtup"]["value"] - 2 * (n * 3.5 + 2.5 + 0.5)) < 0.01)


def _expressway(ctx) -> bool:
    """An expressway DPR: its key features give a design speed of 120 km/h, which only IRC:SP:99 provides for (Table 2.1)"""
    v = (ctx.get("dpr_main", "key_features", "design_speed", default={}) or {}).get("value")
    return bool(v and v >= 120)


@rule("TEC-14", "Expressway geometry (IRC:SP:99-2013)", "technical", "SP99-T2.5",
      "On an expressway (120 km/h), radii, gradients, lane and shoulder widths and the median meet IRC:SP:99-2013 Section 2.")
def r_expressway(ctx, r):
    from .codes import CODES
    if not _expressway(ctx):
        return
    radii = {int(k): v for k, v in CODES["SP99-T2.5"]["values"].items()}
    for h in ctx.get("curve_report", "hcr", default=[]):
        R, V = h["radius"], h["speed"]
        if R is None or h["type"] == "Line" or R > 20000 or not V:
            continue
        lim = radii.get(int(round(V)))
        if not lim:
            continue
        ab, de = lim
        if R >= de:
            check(ctx, r, True)
            continue
        declared = _in_marks(ctx, h["start"], h["end"])
        if R >= ab and declared:
            check(ctx, r, True)
            continue
        # where the four-lane check (TEC-01) already raises this curve at the same weight, do not raise it twice
        if R < 250 or (R < 400 and R >= ab):
            continue
        check(ctx, r, False)
        sev = "Critical" if R < ab else "Major"
        emit(ctx, r, sev, f"Radius {R:g} m below the expressway {'absolute' if R < ab else 'desirable'} minimum at {fmt_ch(h['start'])}",
             f"HCR element {h['sr']} ({fmt_ch(h['start'])}–{fmt_ch(h['end'])}) is designed for {V:.0f} km/h with R = {R:g} m. IRC:SP:99-2013 "
             f"Table 2.5 gives {ab} m absolute and {de} m desirable minimum at {V:.0f} km/h; the absolute minimum applies only in sections named in Schedule B"
             + ("." if R < ab else ", and this curve is not in one."),
             [_ev(h["ev"], "Radius", R)], extracted=R, expected=f"≥ {de} m (≥ {ab} m in a Schedule B section)",
             action="Increase the radius, or name the section in Schedule B and meet the absolute minimum.",
             ch_from=h["start"], ch_to=h["end"], clause="SP99-T2.5")
    g = CODES["SP99-T2.9"]["values"]
    vcr = ctx.get("curve_report", "vcr", default=[])
    for a, b in zip(vcr, vcr[1:]):
        if a["g_out"] is None:
            continue
        G = round(abs(a["g_out"]) * 100, 2)
        if g["plain_limiting"] < G <= 3.30:        # steeper grades are already raised against the four-lane 3.3% (TEC-05)
            check(ctx, r, False)
            emit(ctx, r, "Major", f"Gradient {G:.2f}% exceeds the expressway limiting 3% ({fmt_ch(a['pvi'])}–{fmt_ch(b['pvi'])})",
                 f"Between PVIs at {fmt_ch(a['pvi'])} and {fmt_ch(b['pvi'])} the grade is {a['g_out'] * 100:+.2f}%. IRC:SP:99-2013 Table 2.9 limits "
                 f"plain-terrain expressway gradients to 2.5% ruling and 3% limiting.", [_ev(a["ev"]), _ev(b["ev"])],
                 extracted=G, expected="≤ 3% (limiting), 2.5% ruling", action="Flatten the grade.", ch_from=a["pvi"], ch_to=b["pvi"], clause="SP99-T2.9")
    sb = ctx.get("schedule_b", default={})
    if "paved_width_open" in sb:
        w = sb["paved_width_open"]["value"]
        n = round((w / 2 - 2.0) / 3.5)
        four_lane_build = n >= 2 and abs(w - 2 * (n * 3.5 + 1.5 + 0.5)) < 0.01
        if not check(ctx, r, not four_lane_build):
            emit(ctx, r, "Major", f"Expressway carriageway built to four-lane widths ({w:g} m)",
                 f"Schedule B gives a paved width of {w:g} m in open country: {n} lanes of 3.5 m, a 1.5 m paved shoulder and a 0.5 m edge strip on each side, "
                 f"the build-up of IRC:SP:84. On an expressway IRC:SP:99-2013 asks for 3.75 m lanes (Cl. 2.4) and a 3 m paved plus 2 m earthen outer shoulder (Cl. 2.6.1).",
                 [_ev(sb["paved_width_open"]["ev"], "Paved width", w)], extracted=w, expected="3.75 m lanes, 3 m paved shoulder",
                 action="Revise the cross-section to IRC:SP:99, or record the deviation in Schedule D with its approval.", clause="SP99-2.4")
    m = sb.get("median_width")
    if m:
        flush = CODES["SP99-T2.3"]["values"]["flush"]
        if not check(ctx, r, m["value"] >= flush):
            emit(ctx, r, "Major", f"Median {m['value']:g} m narrower than the expressway minimum {flush:g} m",
                 f"Schedule B adopts a {m['value']:g} m median; IRC:SP:99-2013 Table 2.3 gives 4.5 m for a flush median, 8.0 m where piers stand in it, "
                 f"and 12.0 m minimum for a depressed median.", [_ev(m["ev"], "Median width", m["value"])], extracted=m["value"], expected="≥ 4.5 m (flush)",
                 action="Widen the median to Table 2.3.", clause="SP99-T2.3")


@rule("TRF-01", "Lanes against design-year traffic", "technical", "SP84-DSV",
      "The design-year traffic of the DPR's lane table should fit the capacity of the lanes Schedule B builds, "
      "and not need far fewer.")
def r_traffic_lanes(ctx, r):
    from .codes import CODES
    lc = ctx.get("dpr_main", "lane_config")
    b = ctx.get("schedule_b", default={})
    if not lc or "paved_width_open" not in b:
        return
    w = b["paved_width_open"]["value"]
    per_side = round((w / 2 - 2.0) / 3.5)
    lanes = max(2, 2 * per_side)
    cap = CODES["SP84-DSV"]["values"]
    have = cap.get(str(lanes))      # IRC:64-1990 gives no design service volume above four lanes
    pcu = lc["pcu"]
    evs = [_ev(lc["ev"], "Design-year traffic", pcu), _ev(b["paved_width_open"]["ev"], "Paved width", w)]
    if have and not check(ctx, r, pcu <= have):
        need = next((int(k) for k, v in sorted(cap.items(), key=lambda kv: int(kv[0])) if v >= pcu), None)
        emit(ctx, r, "Major", f"{pcu:,.0f} PCU/day exceeds the {lanes}-lane capacity of {have:,} PCU/day",
             f"The DPR's lane table gives {pcu:,.0f} PCU/day in the design year. Schedule B's paved width of {w:g} m builds "
             f"{lanes} lanes, whose design service volume in plain terrain is {have:,} PCU/day."
             + (f" {need} lanes would carry it." if need else " It needs more than four lanes; IRC:64-1990 gives no design service volume for six or more, so the lane count needs its own capacity study."),
             evs, extracted=pcu, expected=f"≤ {have:,}", action="Justify the lane configuration for the design-year traffic, or widen.",
             confidence=0.8)
    lower = cap.get(str(lanes - 2))
    if lower and pcu < lower * 0.6:
        emit(ctx, r, "Advisory", f"{pcu:,.0f} PCU/day would fit {lanes - 2} lanes",
             f"Design-year traffic of {pcu:,.0f} PCU/day is well inside the {lower:,} PCU/day capacity of {lanes - 2} lanes, "
             f"yet {lanes} lanes are proposed.", evs, extracted=pcu, expected=f"> {int(lower * 0.6):,} for {lanes} lanes",
             action="State the reason for the extra lanes (future growth, network role, safety).", confidence=0.7)


@rule("TEC-13", "Seismic zone for bridges", "technical", "IS1893-Z",
      "A DPR with bridges states its seismic zone and zone factor, the same everywhere, and the factor fits the zone. "
      "PRAMAAN does not know the true zone of the site: there is no openly licensed zone map on this machine.")
def r_seismic(ctx, r):
    from .codes import CODES
    sb = ctx.get("schedule_b", default={})
    bridges = sum(len(sb.get(k) or []) for k in ("new_major_bridges", "new_minor_bridges", "recon_bridges", "flyovers", "rob"))
    if not bridges:
        return
    st = ctx.get("seismic", "statements", default=[]) or []
    if not check(ctx, r, bool(st)):
        emit(ctx, r, "Advisory", f"No seismic zone stated for {bridges} bridges",
             f"Schedule B lists {bridges} bridges, flyovers or ROBs, but no document PRAMAAN read states the seismic zone or zone factor used to design them.",
             [], extracted="not stated", expected="seismic zone and zone factor stated",
             action="State the seismic zone of the site and the zone factor adopted for bridge design, with the map or notification it comes from.", confidence=0.8)
        return
    zones = sorted({x["zone"] for x in st})
    if not check(ctx, r, len(zones) == 1):
        first = {z: next(x for x in st if x["zone"] == z) for z in zones}
        emit(ctx, r, "Major", f"Seismic zone stated as {' and '.join(zones)} in different places",
             "The DPR does not state one seismic zone: " + "; ".join(f"zone {z} in {first[z]['ev']['doc_title']}, page {first[z]['ev']['page']}" for z in zones) + ".",
             [_ev(first[z]["ev"], f"zone {z}") for z in zones], extracted=zones, expected="one seismic zone",
             action="Confirm the seismic zone of the site and make every document and drawing state the same zone and factor.")
    table = CODES["IS1893-Z"]["values"]
    for x in st:
        if x["z"] is None or x["zone"] not in table:
            continue
        if not check(ctx, r, abs(x["z"] - table[x["zone"]]) < 1e-6):
            emit(ctx, r, "Major", f"Zone factor {x['z']:g} does not fit seismic zone {x['zone']}",
                 f"{x['ev']['doc_title']}, page {x['ev']['page']}, gives zone {x['zone']} with Z = {x['z']:g}; zone {x['zone']} has Z = {table[x['zone']]:g}.",
                 [_ev(x["ev"], f"zone {x['zone']}, Z = {x['z']:g}")], extracted=x["z"], expected=table[x["zone"]],
                 action="Use the zone factor of the stated zone in the seismic design of the bridges, or correct the zone.")


# =============================================================================================
# QUANTITIES & COST
# =============================================================================================
@rule("CST-01", "Cost abstract arithmetic", "cost", "NHAI-COST",
      "Sum of sub-estimates = total civil cost; each centage/build-up line equals its stated basis; labels match the arithmetic.")
def r_cost(ctx, r):
    escalation_noted = False
    for role, label, subs_key, tot_key in (("dpr_main", "DPR §10", "cost_subestimates", "cost_totals"),
                                           ("cost_estimate", "Cost workbook RECAP (HAM)", "subestimates", "totals")):
        subs = ctx.get(role, subs_key, default={})
        T = ctx.get(role, tot_key, default={})
        if not T:
            continue
        g = lambda k: T[k]["amount"] if k in T else None  # noqa: E731
        if subs and g("civil"):
            s = sum(x["amount"] or 0 for x in subs.values())
            if not check(ctx, r, abs(s - g("civil")) <= max(10, 1e-6 * s)):
                emit(ctx, r, "Major", f"{label}: sub-estimates sum ≠ Total Civil Cost",
                     f"The {len(subs)} sub-estimates sum to {inr(s)} but the Total Civil Cost is stated as {inr(g('civil'))} "
                     f"(difference {inr(g('civil') - s)}).", [_ev(T["civil"]["ev"], "Total Civil Cost", g("civil"))],
                     extracted=g("civil"), expected=round(s), action="Recompute the abstract.")
        A = g("A")
        lines = [("cess", g("civil") * 0.01 if g("civil") else None, "1% of Total Civil Cost"),
                 ("A", (g("civil") or 0) + (g("cess") or 0) + (g("utility") or 0) if g("civil") else None, "Civil + cess + utility shifting"),
                 ("gst", A * 0.18 if A else None, "18% of (A)"), ("B", (A or 0) + (g("gst") or 0) if A else None, "(A) + GST"),
                 ("ic", A * 0.01 if A else None, "1% of (A)"), ("fin", A * 0.70 * 0.015 if A else None, "1.5% of debt = 1.5% × 70% × (A)"),
                 ("cont", A * 0.01 if A else None, "1% of (A)"), ("sup", A * 0.01 if A else None, "1% of (A)"),
                 ("om", A * 0.025 * 1.18 if A else None, "2.5% of (A) with 18% GST")]
        for k, calc, basis in lines:
            if calc is None or k not in T:
                continue
            v = T[k]["amount"]
            if not check(ctx, r, abs(v - calc) <= max(5, 1e-5 * calc)):
                emit(ctx, r, "Major" if abs(v - calc) > 1e6 else "Minor", f"{label}: '{T[k]['label']}' does not match its stated basis",
                     f"'{T[k]['label']}' is stated as {inr(v)}; applying the stated basis ({basis}) gives {inr(calc)} — a difference of "
                     f"{inr(v - calc)} ({(v - calc) / calc * 100:+.2f}%).", [_ev(T[k]["ev"], T[k]["label"], v)] + ([_ev(T["A"]["ev"], "(A)", A)] if A and k != "A" else []),
                     extracted=round(v), expected=round(calc), action="Correct the computation or restate the basis used (e.g. debt share).")
        if "esc" in T and A and not escalation_noted:  # once per package: the report and the workbook repeat the line
            escalation_noted = True
            yrs = T["esc"]["amount"] / (A * 0.025)
            check(ctx, r, False)
            emit(ctx, r, "Advisory", f"{label}: price escalation implies {yrs:.2f} years at 2.5% p.a.",
                 f"Price escalation of {inr(T['esc']['amount'])} equals {yrs:.2f} × 2.5% of (A). The number of years assumed is not stated in the abstract.",
                 [_ev(T["esc"]["ev"])], extracted=round(yrs, 2), expected="stated construction period",
                 action="State the escalation period explicitly (construction period per Schedule G / J).", confidence=0.8)
        # label vs arithmetic for (C) and TPC
        if all(k in T for k in ("C", "ic", "fin", "idc")) and A:
            from_A = A + g("ic") + g("fin") + g("idc")
            from_B = (g("B") or 0) + g("ic") + g("fin") + g("idc")
            if abs(T["C"]["amount"] - from_A) > 10 and abs(T["C"]["amount"] - from_B) <= 10:
                check(ctx, r, False)
                emit(ctx, r, "Minor", f"{label}: (C) is computed on (B), but labelled '(A+ii+iii+iv)'",
                     f"'{T['C']['label']}' = {inr(T['C']['amount'])} equals (B) + ii + iii + iv ({inr(from_B)}), not (A) + ii + iii + iv ({inr(from_A)}). "
                     f"The label misstates the build-up.", [_ev(T["C"]["ev"])], extracted=round(T["C"]["amount"]), expected=round(from_A),
                     action="Correct the label to (B+ii+iii+iv) or the arithmetic to the stated formula.")
        if all(k in T for k in ("TPC", "C", "D", "E")):
            bcde = (g("B") or 0) + g("C") + g("D") + g("E")
            cde = g("C") + g("D") + g("E")
            if abs(T["TPC"]["amount"] - bcde) > 10 and abs(T["TPC"]["amount"] - cde) <= 10:
                check(ctx, r, False)
                emit(ctx, r, "Major", f"{label}: Total Project Cost labelled '(B+C+D+E)' but computed as C+D+E",
                     f"Total Project Cost {inr(T['TPC']['amount'])} = (C)+(D)+(E). Read literally, '(B+C+D+E)' would give {inr(bcde)} and double-count (B), "
                     f"which is already contained in (C). The label is wrong and could mislead appraisal and sanction.",
                     [_ev(T["TPC"]["ev"]), _ev(T["C"]["ev"])], extracted="(B+C+D+E)", expected="(C+D+E)",
                     action="Correct the formula label in the abstract of cost.")


@rule("CST-02", "DPR cost abstract vs cost workbook", "cost", "SCH-CONSIST",
      "Every sub-estimate and total in the DPR report equals the corresponding figure in the cost workbook.")
def r_cost_xdoc(ctx, r):
    a = ctx.get("dpr_main", "cost_subestimates", default={})
    b = ctx.get("cost_estimate", "subestimates", default={})
    for k, x in a.items():
        y = b.get(k)
        if not y or x["amount"] is None or y["amount"] is None:
            continue
        if not check(ctx, r, abs(x["amount"] - y["amount"]) <= 1):
            emit(ctx, r, "Major", f"Sub-estimate {k} ({x['label']}): report {inr(x['amount'])} vs workbook {inr(y['amount'])}",
                 f"Sub-estimate No. {k} '{x['label']}' is {inr(x['amount'])} (₹{x['amount']:,.0f}) in the DPR cost abstract but {inr(y['amount'])} "
                 f"(₹{y['amount']:,.0f}) in the cost workbook (sheet RECAP (HAM)); difference ₹{x['amount'] - y['amount']:,.0f}.",
                 [_ev(x["ev"], "DPR report", x["amount"]), _ev(y["ev"], "Workbook", y["amount"])], extracted=x["amount"], expected=y["amount"],
                 action="Freeze one estimate revision and regenerate the DPR abstract from it.")
    ta = ctx.get("dpr_main", "cost_totals", default={})
    tb = ctx.get("cost_estimate", "totals", default={})
    for k in ("civil", "A", "B", "C", "D"):
        if k in ta and k in tb and not check(ctx, r, abs(ta[k]["amount"] - tb[k]["amount"]) <= 1):
            emit(ctx, r, "Major" if abs(ta[k]["amount"] - tb[k]["amount"]) > 1e-3 * tb[k]["amount"] else "Minor", f"{ta[k]['label']}: report {inr(ta[k]['amount'])} vs workbook {inr(tb[k]['amount'])}",
                 f"'{ta[k]['label']}' differs between the DPR report (₹{ta[k]['amount']:,.0f}) and the workbook (₹{tb[k]['amount']:,.0f}).",
                 [_ev(ta[k]["ev"], "DPR report"), _ev(tb[k]["ev"], "Workbook")], extracted=ta[k]["amount"], expected=tb[k]["amount"],
                 action="Use a single approved revision of the estimate across all DPR volumes.")


@rule("CST-03", "Cost workbook integrity", "cost", "DATA-INTEGRITY",
      "No broken references; no content carried over from other projects.")
def r_wb(ctx, r):
    c = ctx.get("cost_estimate", default={})
    errs = c.get("formula_errors", [])
    by_sheet = Counter()
    for e in errs:
        by_sheet[e["sheet"]] += e.get("count", 1) if e["cell"] == "…" else 1
    totals = {}
    for sheet in by_sheet:
        totals[sheet] = next((e["count"] for e in errs if e["sheet"] == sheet and e.get("count")), by_sheet[sheet])
    key = [s_ for s_ in totals if s_ in ("Normative", "RECAP (HAM)", "RECAP (EPC)")]
    rest = {k_: v_ for k_, v_ in totals.items() if k_ not in key}
    for sheet in key:
        check(ctx, r, False)
        cells = [e["cell"] for e in errs if e["sheet"] == sheet and e["cell"] != "…"][:6]
        emit(ctx, r, "Major", f"{totals[sheet]} broken references in sheet '{sheet}'",
             f"Sheet '{sheet}' of the cost workbook contains {totals[sheet]} cells evaluating to #REF!/#N/A/#VALUE! (e.g. {', '.join(cells)}). "
             f"The normative-cost comparison that NHAI uses to benchmark the estimate therefore cannot be reproduced.",
             [{"doc": "cost_estimate", "doc_title": c.get("file"), "file": c.get("file"), "page": None, "sheet": sheet, "cell": ", ".join(cells),
               "table": f"Workbook sheet '{sheet}'", "row_text": f"{totals[sheet]} error cells", "boxes": []}],
             extracted=totals[sheet], expected=0, action="Restore the referenced sheets/ranges and re-issue the workbook.")
    if rest:
        check(ctx, r, False)
        n_tot = sum(rest.values())
        top = sorted(rest.items(), key=lambda kv: -kv[1])
        emit(ctx, r, "Major", f"{n_tot} broken formula results across {len(rest)} quantity sheets",
             f"{len(rest)} measurement/abstract sheets of the cost workbook contain {n_tot} error cells (#REF!/#N/A/#VALUE!). Largest: " +
             ", ".join(f"'{k_}' ({v_})" for k_, v_ in top[:6]) + ". Quantities in these sheets cannot be traced to their measurements.",
             [{"doc": "cost_estimate", "doc_title": c.get("file"), "file": c.get("file"), "page": None, "sheet": k_, "cell": ", ".join(
                 [e["cell"] for e in errs if e["sheet"] == k_ and e["cell"] != "…"][:4]), "table": f"Workbook sheet '{k_}'",
               "row_text": f"{v_} error cells", "boxes": [], "value": v_} for k_, v_ in top[:12]],
             extracted=n_tot, expected=0, action="Repair broken links in measurement sheets and re-issue the workbook with an integrity report.")
    gaz = ctx.get("gazetteer", default=set())
    for f in c.get("foreign_refs", []):
        places = [p.strip() for p in f["places"].replace("&", ",").replace(" and ", ",").split(",") if p.strip()]
        unknown = [p for p in places if p.lower() not in gaz]
        if unknown and not check(ctx, r, False):
            emit(ctx, r, "Major", f"Out-of-project location '{f['places']}' in cost workbook",
                 f"Sheet '{f['sheet']}' cell {f['cell']} reads '{f['text']}'. The place name(s) {', '.join(unknown)} do not occur in this "
                 f"project's Schedules A and B, indicating an item carried over from another project's estimate.",
                 [{"doc": "cost_estimate", "doc_title": c.get("file"), "file": c.get("file"), "page": None, "sheet": f["sheet"], "cell": f["cell"],
                   "table": f"Workbook sheet '{f['sheet']}'", "row_text": f["text"], "boxes": []}],
                 extracted=f["text"], expected="items located on the project corridor",
                 action="Remove or replace the item with project-specific quantities and locations.", confidence=0.85)


# =============================================================================================
def run_rules(data: dict, progress=None, pack: dict | None = None) -> dict:
    """pack: a rule pack (rules/packs.py); the active one when not given"""
    from . import packs
    if pack is None:
        pack = packs.load(packs.active_name())
    token = packs.use(pack)
    try:
        return _run(data, progress, pack)
    finally:
        packs.reset(token)


def _run(data: dict, progress, pack: dict) -> dict:
    ctx = Ctx(d=data)
    per_rule = []
    for i, r in enumerate(RULES):
        n0 = len(ctx.obs)
        s = (pack.get("rules") or {}).get(r.id) or {}
        err = None
        if s.get("enabled", True):
            try:
                r.fn(ctx, r)
            except Exception as e:  # rule failures must never abort a review
                err = f"{type(e).__name__}: {e}"
            if s.get("severity"):
                for o in ctx.obs[n0:]:
                    if o["severity"] != s["severity"]:
                        o["tags"] = o["tags"] + [f"severity set by rule pack '{pack.get('name')}' (rule gave {o['severity']})"]
                        o["severity"] = s["severity"]
        per_rule.append({"id": r.id, "title": r.title, "area": r.area, "area_label": AREAS[r.area], "clause": cite(r.clause),
                         "description": r.description, "checks": ctx.checks[r.id], "passed": ctx.passed[r.id],
                         "observations": len(ctx.obs) - n0, "error": err, "enabled": s.get("enabled", True), "severity_set": s.get("severity")})
        if progress:
            progress(i + 1, len(RULES), r, per_rule[-1])
    # de-duplicate ids
    seen = {}
    for o in ctx.obs:
        if o["id"] in seen:
            seen[o["id"]] += 1
            o["id"] = f"{o['id']}-{seen[o['id']]}"
        else:
            seen[o["id"]] = 0
    ctx.obs.sort(key=lambda o: (SEV_ORDER[o["severity"]], o["area"], o["ch_from"] or 0))
    return {"observations": ctx.obs, "rules": per_rule,
            "summary": {"checks": sum(ctx.checks.values()), "passed": sum(ctx.passed.values()),
                        "by_severity": dict(Counter(o["severity"] for o in ctx.obs)),
                        "by_area": dict(Counter(o["area"] for o in ctx.obs))}}


# the rest of the rules: loaded here so that no caller can run the engine with only some of them
from . import boq, drawings  # noqa: E402,F401
