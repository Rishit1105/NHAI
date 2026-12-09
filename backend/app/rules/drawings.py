"""DRG rules: what the drawings show against Schedule B, the cross-section schedule and the drawing list."""
from __future__ import annotations

import re
from collections import Counter

from ..ingest.chainage import fmt_ch
from .engine import _ev, check, emit, rule
from .packs import param

NAMES = {"flyover": "flyover", "major_bridge": "major bridge", "minor_bridge": "minor bridge", "vup": "VUP", "lvup": "LVUP", "svup": "SVUP", "pup": "PUP"}
SOURCES = {"flyover": ["flyovers"], "major_bridge": ["new_major_bridges"], "minor_bridge": ["new_minor_bridges", "recon_bridges"],
           "vup": ["vup"], "lvup": ["lvup"], "svup": ["svup"], "pup": ["pup"]}
# PRAMAAN's own tolerances; a rule pack can change them (rules/packs.py)
def SAME():
    return float(param("drawings.same_structure_m"))      # a drawing and a schedule row of one kind within this distance (m) are the same structure


def CH_TOL():
    return float(param("drawings.chainage_tolerance_m"))  # chainages further apart than this (m) are reported


def LEN_TOL():
    return float(param("drawings.length_tolerance_m"))    # metres


def sheets(ctx) -> list[dict]:
    return [s for role in ("gad_drawings", "tcs_drawings") for s in ctx.get(role, "sheets", default=[])]


def gads(ctx) -> list[dict]:
    return [s for s in sheets(ctx) if s["kind"] in NAMES and s["ch"] is not None]


def structures(ctx) -> list[dict]:
    return [{**x, "kind": k} for k, keys in SOURCES.items() for key in keys for x in ctx.get("schedule_b", key, default=[]) or [] if x.get("ch") is not None]


def pair(ctx) -> tuple[list[tuple[dict, dict]], list[dict], list[dict]]:
    """(drawing, schedule row) pairs, closest first and one to one; then the drawings and the rows left over"""
    g, s = gads(ctx), structures(ctx)
    cand = sorted((abs(a["ch"] - b["ch"]), i, j) for i, a in enumerate(g) for j, b in enumerate(s) if a["kind"] == b["kind"] and abs(a["ch"] - b["ch"]) <= SAME())
    ui, uj, out = set(), set(), []
    for _, i, j in cand:
        if i not in ui and j not in uj:
            ui.add(i)
            uj.add(j)
            out.append((g[i], s[j]))
    return out, [x for i, x in enumerate(g) if i not in ui], [x for j, x in enumerate(s) if j not in uj]


def val(s, k):
    return (s["fields"].get(k) or {}).get("value")


def fev(s, k, label=None):
    f = s["fields"].get(k)
    return _ev(f["ev"], label or f"Drawing {no(s)}") if f else _ev(s["ev"], label or f"Drawing {no(s)}")


def conf(*pairs):
    """as sure as the least sure value relied on"""
    return min([0.95] + [s["fields"][k]["conf"] for s, k in pairs if k in s["fields"]])


def no(s):
    return val(s, "drawing_no") or f"sheet {s['page']}"


def rev(x):
    """R0, RO, Rev-0 and 0 are one revision (OCR reads the zero as a letter)"""
    x = re.sub(r"^(REV\.?|R)[\s-]*", "", str(x or "").upper().strip())
    return "0" if x == "O" else x


def spans_text(sp):
    return " + ".join(f"{n} x {s:g} m" for n, s in sp)


def total(sp):
    return sum(n * s for n, s in sp)


@rule("DRG-01", "GAD span arrangement vs Schedule B", "schedule", "SCH-CONSIST",
      "Number and length of spans on each general arrangement drawing equal the Schedule B row for that structure.")
def drg01(ctx, r):
    for g, s in pair(ctx)[0]:
        a, b = val(g, "spans"), s.get("spans")
        if not a or not b or "existing" in s["ev"]["row_text"].lower():     # a reconstruction row may list the old spans
            continue
        key = lambda sp: sorted((int(n), round(float(x), 2)) for n, x in sp)    # noqa: E731
        if check(ctx, r, key(a) == key(b)):
            continue
        diff = total(a) - total(b)
        name = NAMES[g["kind"]]
        emit(ctx, r, "Major", f"Spans of the {name} at {fmt_ch(s['ch'])} differ: drawing and Schedule B",
             f"Drawing {no(g)} shows {spans_text(a)} (total {total(a):g} m) for the {name} at {fmt_ch(g['ch'])}. Schedule B lists {spans_text(b)} (total {total(b):g} m), "
             f"a difference of {abs(diff):g} m in total span.",
             [fev(g, "spans"), _ev(s["ev"], "Schedule B")], extracted=spans_text(a), expected=f"{spans_text(b)} (Schedule B)",
             action="Confirm the arrangement from the hydraulic and structural design, then revise the drawing or Schedule B so both agree before bidding.",
             ch_from=s["ch"], confidence=conf((g, "spans")))


@rule("DRG-02", "GAD chainage vs Schedule B", "schedule", "SCH-CONSIST",
      f"Each structure is drawn at its Schedule B chainage (tolerance {CH_TOL():g} m, set by PRAMAAN).")
def drg02(ctx, r):
    for g, s in pair(ctx)[0]:
        d = g["ch"] - s["ch"]
        if check(ctx, r, abs(d) <= CH_TOL()):
            continue
        name = NAMES[g["kind"]]
        emit(ctx, r, "Major" if abs(d) > 50 else "Minor", f"{name[0].upper() + name[1:]} at {fmt_ch(s['ch'])} is drawn {abs(d):.0f} m away",
             f"Drawing {no(g)} places the {name} at {fmt_ch(g['ch'])}; Schedule B lists it at {fmt_ch(s['ch'])}, {abs(d):.0f} m apart. They are taken to be the same "
             f"structure because they are of one kind and no other is closer.",
             [fev(g, "chainage"), _ev(s["ev"], "Schedule B")], extracted=fmt_ch(g["ch"]), expected=f"{fmt_ch(s['ch'])} (Schedule B)",
             action="Confirm the location on the plan and profile, and correct the drawing or Schedule B.", ch_from=min(g["ch"], s["ch"]), ch_to=max(g["ch"], s["ch"]),
             confidence=min(0.9, conf((g, "chainage"))))


@rule("DRG-03", "Every structure has a drawing", "completeness", "SCH-CONSIST",
      "Each flyover, bridge and underpass in Schedule B has a general arrangement drawing in the package.")
def drg03(ctx, r):
    ss = structures(ctx)
    if not ss:
        return
    if not gads(ctx):
        check(ctx, r, False)
        emit(ctx, r, "Advisory", "No general arrangement drawings were read in this package",
             f"Schedule B lists {len(ss)} flyovers, bridges and underpasses, but no general arrangement drawing was found or could be read in the package. "
             "Their spans, levels and chainages could not be checked against drawings.", [_ev(ss[0]["ev"], "First structure in Schedule B")],
             action="Add the drawings volume to the package, or ask the consultant for it.", confidence=0.8)
        return
    paired, _, missing = pair(ctx)
    for _ in paired:
        check(ctx, r, True)
    unread = sum(1 for x in sheets(ctx) if x["status"] == "unread")
    for s in missing:
        check(ctx, r, False)
        name = NAMES[s["kind"]]
        caveat = f" {unread} sheet(s) in the package could not be read, and one of them may be this drawing." if unread else ""
        emit(ctx, r, "Minor" if unread else "Major", f"No drawing for the {name} at {fmt_ch(s['ch'])}",
             f"Schedule B lists a {name} at {fmt_ch(s['ch'])}. None of the {len(gads(ctx))} general arrangement drawings read is for a {name} within {SAME():g} m of it.{caveat}",
             [_ev(s["ev"], "Schedule B")], extracted="No drawing", expected="One general arrangement drawing",
             action="Obtain the missing general arrangement drawing from the consultant.", ch_from=s["ch"], confidence=0.6 if unread else 0.9)


@rule("DRG-04", "Every drawing has a structure", "completeness", "SCH-CONSIST",
      "Each general arrangement drawing is of a structure that Schedule B lists.")
def drg04(ctx, r):
    if not structures(ctx):
        return
    paired, orphan, _ = pair(ctx)
    for _ in paired:
        check(ctx, r, True)
    for g in orphan:
        check(ctx, r, False)
        name = NAMES[g["kind"]]
        emit(ctx, r, "Major", f"Drawing {no(g)} is of a {name} that Schedule B does not list",
             f"Drawing {no(g)} shows a {name} at {fmt_ch(g['ch'])}. Schedule B lists no {name} within {SAME():g} m of it.",
             [fev(g, "chainage")], extracted=f"{name} at {fmt_ch(g['ch'])}", expected="Listed in Schedule B",
             action="Add the structure to Schedule B and the cost estimate, or withdraw the drawing.", ch_from=g["ch"], confidence=min(0.9, conf((g, "chainage"))))


@rule("DRG-05", "Drawing list vs title blocks", "completeness", "SCH-CONSIST",
      "Every sheet is in the list of drawings with the same revision, every listed drawing is present, and numbers are unique.")
def drg05(ctx, r):
    for role in ("gad_drawings", "tcs_drawings"):
        index = ctx.get(role, "index", default=[]) or []
        sh = [s for s in ctx.get(role, "sheets", default=[]) if s["kind"] != "index"]
        for n, c in Counter(val(s, "drawing_no") for s in sh if val(s, "drawing_no")).items():
            if check(ctx, r, c == 1):
                continue
            same = [s for s in sh if val(s, "drawing_no") == n]
            emit(ctx, r, "Minor", f"Drawing number {n} is used on {c} sheets", f"Sheets {', '.join(str(s['page']) for s in same)} all carry the drawing number {n}.",
                 [fev(s, "drawing_no") for s in same[:4]], extracted=f"{c} sheets", expected="1 sheet", action="Give each sheet its own number.")
        if not index:
            continue
        listed = {x["drawing_no"]: x for x in index}
        for s in sh:
            n = val(s, "drawing_no")
            x = listed.get(n)
            if not n or (s["source"] == "ocr" and x is None):      # an OCR slip in the number is not a missing entry
                continue
            if not check(ctx, r, x is not None):
                emit(ctx, r, "Minor", f"Drawing {n} is not in the list of drawings", f"Sheet {s['page']} is drawing {n}, which the list of drawings does not contain.",
                     [fev(s, "drawing_no"), _ev(index[0]["ev"], "List of drawings")], extracted="Not listed", expected="Listed", action="Update the list of drawings.", ch_from=s["ch"])
                continue
            a, b = val(s, "revision"), x["revision"]
            if a and b and not check(ctx, r, rev(a) == rev(b)):
                emit(ctx, r, "Minor", f"Drawing {n}: sheet is {a}, list says {b}",
                     f"The title block of drawing {n} says revision {a}; the list of drawings says {b}. The package may hold a superseded sheet.",
                     [fev(s, "revision"), _ev(x["ev"], "List of drawings")], extracted=a, expected=f"{b} (list of drawings)",
                     action="Confirm the current revision and replace the superseded sheet or correct the list.", ch_from=s["ch"], confidence=conf((s, "revision")))
        have = {val(s, "drawing_no") for s in sh}
        if all(val(s, "drawing_no") and s["source"] != "ocr" for s in sh):
            for n, x in listed.items():
                if not check(ctx, r, n in have):
                    emit(ctx, r, "Minor", f"Listed drawing {n} is not in the package", f"The list of drawings contains {n}, but no sheet carries that number.",
                         [_ev(x["ev"], "List of drawings")], extracted="No sheet", expected="One sheet", action="Obtain the drawing or correct the list.", ch_from=x["ch"])


@rule("DRG-06", "Dimensions on a drawing add up", "technical", "SCH-CONSIST",
      "On each general arrangement drawing the span dimensions, the stated span arrangement and the overall length agree.")
def drg06(ctx, r):
    for g in gads(ctx):
        o, c, sp = val(g, "overall"), val(g, "chain"), val(g, "spans")
        parts = [(v, lab, k) for v, lab, k in ((c, "the span dimensions add up to", "chain"), (total(sp) if sp else None, "the stated arrangement gives", "spans")) if v is not None]
        if o is None or not parts:
            continue
        bad = [p for p in parts if abs(p[0] - o) > LEN_TOL()]
        if check(ctx, r, not bad):
            continue
        emit(ctx, r, "Minor", f"Dimensions on drawing {no(g)} do not add up",
             f"Drawing {no(g)} ({NAMES[g['kind']]} at {fmt_ch(g['ch'])}) states an overall length of {o:g} m, but " + " and ".join(f"{lab} {v:g} m" for v, lab, _ in bad) + ".",
             [fev(g, "overall")] + [fev(g, k, f"Drawing {no(g)}: {k}") for _, _, k in bad], extracted=f"{o:g} m", expected=f"{bad[0][0]:g} m",
             action="Confirm whether the overall length includes expansion gaps and abutments; if not, correct the drawing.", ch_from=g["ch"],
             confidence=min(0.85, conf((g, "overall"), (g, "chain"), (g, "spans"))))


@rule("DRG-07", "Cross-section drawings vs Schedule B", "schedule", "SCH-CONSIST",
      "Paved width and median on each cross-section drawing equal Schedule B, and every cross-section type used has a drawing.")
def drg07(ctx, r):
    t = [s for s in sheets(ctx) if s["kind"] == "tcs"]
    if not t:
        return
    for s in t:
        name = val(s, "tcs") or no(s)
        want = ctx.get("schedule_b", {"open": "paved_width_open", "builtup": "paved_width_builtup"}.get(s["setting"], ""))
        todo = [("paved_width", want, "paved carriageway")] if want else []
        if s["setting"] == "open" and ctx.get("schedule_b", "median_width"):
            todo.append(("median", ctx.get("schedule_b", "median_width"), "median"))
        for k, w, what in todo:
            v = val(s, k)
            if v is None or w.get("value") is None or check(ctx, r, abs(v - w["value"]) <= LEN_TOL()):
                continue
            emit(ctx, r, "Major", f"{name}: {what} drawn {v:g} m, Schedule B says {w['value']:g} m",
                 f"Cross-section drawing {no(s)} ({name}) dimensions the {what} at {v:g} m in total. Schedule B requires {w['value']:g} m "
                 f"{'in built-up sections' if s['setting'] == 'builtup' else 'in open country'}.",
                 [fev(s, k), _ev(w["ev"], "Schedule B")], extracted=f"{v:g} m", expected=f"{w['value']:g} m",
                 action="Revise the drawing to the Schedule B width, or correct Schedule B and the quantities that follow from it.", confidence=conf((s, k)))
    have = {val(s, "tcs") for s in t}
    used = {}
    for x in ctx.get("schedule_b", "tcs", default=[]) or []:
        if x.get("tcs"):
            used.setdefault(x["tcs"].replace(" ", "").upper(), x)
    if all(val(s, "tcs") for s in t):
        for n, x in used.items():
            if not check(ctx, r, n in have):
                emit(ctx, r, "Major", f"No cross-section drawing for {n}", f"Schedule B uses {n}, but no drawing of it was found among the {len(t)} cross-section sheets read.",
                     [_ev(x["ev"], "Schedule B")], extracted="No drawing", expected=f"Drawing of {n}", action="Obtain the missing typical cross section.", ch_from=x["from"], ch_to=x["to"], confidence=0.85)


@rule("DRG-08", "Underpass clearance on the drawing vs Schedule B", "schedule", "SCH-CONSIST",
      "Vertical clearance on each underpass drawing equals Schedule B.")
def drg08(ctx, r):
    for g, s in pair(ctx)[0]:
        a, b = val(g, "clearance"), s.get("vertical_clearance")
        if a is None or b is None or check(ctx, r, abs(a - b) <= LEN_TOL()):
            continue
        emit(ctx, r, "Major", f"{NAMES[g['kind']]} at {fmt_ch(s['ch'])}: clearance drawn {a:g} m, Schedule B says {b:g} m",
             f"Drawing {no(g)} gives a vertical clearance of {a:g} m; Schedule B gives {b:g} m.", [fev(g, "clearance"), _ev(s["ev"], "Schedule B")],
             extracted=f"{a:g} m", expected=f"{b:g} m", action="Confirm the clearance and make the two documents agree.", ch_from=s["ch"], confidence=conf((g, "clearance")))


@rule("DRG-09", "Drawing sheets that could not be read", "extraction", "SCH-CONSIST",
      "Lists sheets whose structure or chainage could not be read, so that an officer checks them by eye.")
def drg09(ctx, r):
    sh = [s for s in sheets(ctx) if s["kind"] != "index"]
    bad = [s for s in sh if not check(ctx, r, s["status"] == "read")]
    if bad:
        why = next((s["error"] for s in bad if s.get("error")), None)
        emit(ctx, r, "Advisory", f"{len(bad)} drawing sheet(s) could not be read",
             f"{len(bad)} of {len(sh)} drawing sheets gave no usable structure type and chainage, so no drawing check covers them." + (f" {why}." if why else ""),
             [_ev(s["ev"], f"Sheet {s['page']}") for s in bad[:8]], action="Check these sheets by eye, or ask for drawings with a text layer.", confidence=0.95)
