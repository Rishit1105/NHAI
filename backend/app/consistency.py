"""Cross-document consistency matrix.

One row per project parameter, one column per document. A cell holds the value that document states,
with the evidence pointer of the line or cell it came from. A row is a conflict only when two or more
documents state the parameter and the values differ by more than the row's tolerance. A blank cell
means "not stated in this document": nothing is inferred to fill it.

The matrix is built from what the extractors already return, so it adds no reading of its own. Rows
whose conflicts another rule already raises name that rule in `covered_by`; rule CON-08 raises an
observation only for conflicts in rows that no other rule checks.
"""
from __future__ import annotations

from collections import Counter

from .config import DOC_ROLES
from .ingest.chainage import fmt_ch

# the documents, in the order an officer reads them
COLUMNS = ["dpr_main", "schedule_b", "tcs_schedule", "gad_drawings", "tcs_drawings",
           "curve_report", "cost_estimate", "alignment_kml"]
SHORT = {"dpr_main": "Main report", "schedule_a": "Schedule A", "schedule_b": "Schedule B", "tcs_schedule": "TCS schedule",
         "schedule_d": "Schedule D", "gad_drawings": "GADs", "tcs_drawings": "TCS drawings", "curve_report": "Curve report",
         "cost_estimate": "Cost estimate", "alignment_kml": "Alignment KMZ"}
GROUPS = ["Extent", "Design standards", "Proposed structures", "Pavement", "Cost"]


def _get(d, *path):
    for p in path:
        if not isinstance(d, dict) or p not in d:
            return None
        d = d[p]
    return d


def _cell(value, ev=None, *, display=None, note=None, more=None):
    if value is None:
        return None
    evs = [e for e in ([ev] + list(more or [])) if e]
    return {"value": value, "display": display if display is not None else _fmt(value), "ev": evs[:4], "note": note}


def _fmt(v):
    if isinstance(v, float):
        return f"{v:,.3f}".rstrip("0").rstrip(".") if v != int(v) else f"{int(v):,}"
    return str(v)


def _kf(d, key):
    k = _get(d, "dpr_main", "key_features", key)
    if not k or k.get("value") is None:
        return None
    if k.get("hi") is not None:     # a range such as "80-100 kmph" agrees with any value inside it
        c = _cell(float(k["hi"]), k.get("ev"), display=f"{_fmt(float(k['lo']))}–{_fmt(float(k['hi']))}", note="range")
        c["range"] = [float(k["lo"]), float(k["hi"])]
        return c
    return _cell(float(k["value"]), k.get("ev"))


def _count(d, role, *keys, where=None):
    """number of items in one or more lists of a document; None when the document has none of the lists"""
    doc = d.get(role)
    if not isinstance(doc, dict) or not any(k in doc for k in keys):
        return None
    items = [x for k in keys for x in (doc.get(k) or []) if where is None or where(x)]
    return _cell(float(len(items)), items[0].get("ev") if items else None,
                 note=f"{len(items)} itemised" + (f" ({', '.join(fmt_ch(x['ch']) for x in items[:3] if x.get('ch') is not None)}{'…' if len(items) > 3 else ''})" if items and items[0].get("ch") is not None else ""),
                 more=[x.get("ev") for x in items[1:3]])


def _sheets(d, role, kinds):
    g = d.get(role)
    if not isinstance(g, dict) or not g.get("sheets"):
        return None
    ss = [s for s in g["sheets"] if s.get("kind") in kinds]
    return _cell(float(len(ss)), ss[0].get("ev") if ss else None, note=f"{len(ss)} sheet{'s' * (len(ss) != 1)}",
                 more=[s.get("ev") for s in ss[1:3]])


def _tcs_ends(d, role, end):
    rows = _get(d, role, "tcs") if role == "tcs_schedule" else _get(d, "schedule_b", "tcs")
    if not rows:
        return None
    r = min(rows, key=lambda x: x["from"]) if end == "from" else max(rows, key=lambda x: x["to"])
    return _cell(float(r[end]), r.get("ev"), display=fmt_ch(r[end]))


def _ch(v, ev):
    return None if v is None else _cell(float(v), ev, display=fmt_ch(v))


def _tcs_field(d, field):
    """most common value of a field across the cross-section drawings"""
    ss = [s for s in (_get(d, "tcs_drawings", "sheets") or []) if isinstance(_get(s, "fields", field), dict)]
    if not ss:
        return None
    vals = Counter(s["fields"][field]["value"] for s in ss)
    v, n = vals.most_common(1)[0]
    first = next(s for s in ss if s["fields"][field]["value"] == v)
    return _cell(float(v), first["fields"][field].get("ev") or first.get("ev"),
                 note=f"on {n} of {len(ss)} sheets" + (f"; also {', '.join(_fmt(float(x)) for x in vals if x != v)}" if len(vals) > 1 else ""))


def _crust(d, layer, src):
    if src == "dpr_main":
        x = _get(d, "dpr_main", "pavement_flexible", layer)
        return None if not x or x.get("mcw") is None else _cell(float(x["mcw"]), x.get("ev"))
    x = _get(d, "schedule_b", "pavement_min", "flexible", layer)
    return None if not x or x.get("value") is None else _cell(float(x["value"]), x.get("ev"), note="minimum")


def _cost(d, role, key):
    x = _get(d, role, "cost_totals" if role == "dpr_main" else "totals", key)
    if not x or x.get("amount") is None:
        return None
    return _cell(float(x["amount"]), x.get("ev"), display=f"₹{x['amount'] / 1e7:,.2f} Cr")


def _max_speed(d):
    rows = [x for x in (_get(d, "curve_report", "hcr") or []) if x.get("speed")]
    if not rows:
        return None
    top = max(rows, key=lambda x: x["speed"])
    return _cell(float(top["speed"]), top.get("ev"), note="highest speed in the curve table")


def _curve_end(d):
    rows = _get(d, "curve_report", "hcr") or []
    ends = [x for x in rows if x.get("end") is not None]
    if not ends:
        return None
    r = max(ends, key=lambda x: x["end"])
    return _cell(float(r["end"]), r.get("ev"), display=fmt_ch(r["end"]))


def _kml(d, key):
    a = d.get("alignment_kml")
    if not isinstance(a, dict) or a.get(key) is None:
        return None
    ev = {"doc": "alignment_kml", "doc_title": a.get("file"), "file": a.get("file"), "page": None,
          "table": "Alignment chainage labels", "row_text": f"{'first' if key == 'start' else 'last'} label {fmt_ch(a[key])}", "boxes": []}
    return _cell(float(a[key]), ev, display=fmt_ch(a[key]))


def _length(d, src):
    if src == "schedule_b":
        e = _get(d, "schedule_b", "extent")
        return None if not e else _cell(round((e["to"] - e["from"]) / 1000, 3), e.get("ev"), note=f"{fmt_ch(e['from'])} to {fmt_ch(e['to'])}")
    if src == "tcs_schedule":
        rows = _get(d, "tcs_schedule", "tcs")
        if not rows:
            return None
        a, b = min(x["from"] for x in rows), max(x["to"] for x in rows)
        return _cell(round((b - a) / 1000, 3), rows[0].get("ev"), note=f"{fmt_ch(a)} to {fmt_ch(b)}")
    if src == "alignment_kml":
        a = d.get("alignment_kml")
        if not isinstance(a, dict) or a.get("end") is None:
            return None
        return _cell(round((a["end"] - (a.get("start") or 0)) / 1000, 3), _kml(d, "end")["ev"][0],
                     note=f"{fmt_ch(a.get('start') or 0)} to {fmt_ch(a['end'])}")
    if src == "dpr_main":
        return _kf(d, "road_length")


# which existing observations belong to a row: the rule ids in covered_by plus a word in the title
MATCH = {"length": r"length|ends at", "start_ch": r"start|begin|gap|coverage", "end_ch": r"\bend|ends at|beyond|coverage",
         "paved_width": r"width|paved", "median": r"median", "major_bridges": r"major bridge", "minor_bridges": r"minor bridge",
         "flyovers": r"flyover", "vup": r"\bVUP", "lvup": r"\bLVUP", "pup": r"\bPUP", "box_culverts": r"box culvert",
         "pipe_culverts": r"pipe culvert", "crust_bc": r"\bBC\b", "crust_dbm": r"\bDBM\b", "civil_cost": r"civil",
         "project_cost": r"project cost|total"}


# key, group, label, unit, tolerance, compare, covered_by, {column: getter}
# compare: "equal" (all stated values agree within tolerance) or "floor" (Schedule B states a minimum the others must meet)
ROWS = [
    ("length", "Extent", "Design length", "km", 0.0005, "equal", ["CON-03"], {
        "dpr_main": lambda d: _length(d, "dpr_main"), "schedule_b": lambda d: _length(d, "schedule_b"),
        "tcs_schedule": lambda d: _length(d, "tcs_schedule"), "alignment_kml": lambda d: _length(d, "alignment_kml")}),
    ("start_ch", "Extent", "Start chainage", "ch", 0.5, "equal", ["SCH-02", "SCH-03"], {
        "dpr_main": lambda d: _ch(_get(d, "dpr_main", "lane_config", "from"), _get(d, "dpr_main", "lane_config", "ev")),
        "schedule_b": lambda d: _ch(_get(d, "schedule_b", "extent", "from"), _get(d, "schedule_b", "extent", "ev")),
        "tcs_schedule": lambda d: _tcs_ends(d, "tcs_schedule", "from"), "alignment_kml": lambda d: _kml(d, "start")}),
    ("end_ch", "Extent", "End chainage", "ch", 0.5, "equal", ["CON-03", "SCH-02", "SCH-03"], {
        "dpr_main": lambda d: _ch(_get(d, "dpr_main", "lane_config", "to"), _get(d, "dpr_main", "lane_config", "ev")),
        "schedule_b": lambda d: _ch(_get(d, "schedule_b", "extent", "to"), _get(d, "schedule_b", "extent", "ev")),
        "tcs_schedule": lambda d: _tcs_ends(d, "tcs_schedule", "to"), "curve_report": _curve_end,
        "alignment_kml": lambda d: _kml(d, "end")}),
    ("design_speed", "Design standards", "Design speed", "km/h", 0.01, "equal", [], {
        "dpr_main": lambda d: _kf(d, "design_speed"),
        "schedule_b": lambda d: (lambda x: _cell(float(x["value"]), x.get("ev")) if x else None)(_get(d, "schedule_b", "design_speed")),
        "curve_report": _max_speed}),
    ("paved_width", "Design standards", "Paved carriageway width (open country)", "m", 0.01, "equal", ["DRG-07"], {
        "schedule_b": lambda d: (lambda x: _cell(float(x["value"]), x.get("ev")) if x else None)(_get(d, "schedule_b", "paved_width_open")),
        "tcs_drawings": lambda d: _tcs_field(d, "paved_width")}),
    ("median", "Design standards", "Median width", "m", 0.01, "equal", ["DRG-07"], {
        "schedule_b": lambda d: (lambda x: _cell(float(x["value"]), x.get("ev")) if x else None)(_get(d, "schedule_b", "median_width")),
        "tcs_drawings": lambda d: _tcs_field(d, "median")}),
    ("major_bridges", "Proposed structures", "Major bridges", "no.", 0, "equal", ["CON-01", "DRG-03", "DRG-04"], {
        "dpr_main": lambda d: _kf(d, "major_bridges"), "schedule_b": lambda d: _count(d, "schedule_b", "new_major_bridges"),
        "gad_drawings": lambda d: _sheets(d, "gad_drawings", {"major_bridge"})}),
    ("minor_bridges", "Proposed structures", "Minor bridges", "no.", 0, "equal", ["CON-01", "DRG-03", "DRG-04"], {
        "dpr_main": lambda d: _kf(d, "minor_bridges"), "schedule_b": lambda d: _count(d, "schedule_b", "new_minor_bridges", "recon_bridges"),
        "gad_drawings": lambda d: _sheets(d, "gad_drawings", {"minor_bridge"})}),
    ("flyovers", "Proposed structures", "Flyovers", "no.", 0, "equal", ["CON-01", "DRG-03", "DRG-04"], {
        "dpr_main": lambda d: _kf(d, "flyovers"), "schedule_b": lambda d: _count(d, "schedule_b", "flyovers"),
        "gad_drawings": lambda d: _sheets(d, "gad_drawings", {"flyover"})}),
    ("vup", "Proposed structures", "Vehicular underpasses (VUP)", "no.", 0, "equal", ["CON-01", "DRG-03", "DRG-04"], {
        "dpr_main": lambda d: _kf(d, "vup"), "schedule_b": lambda d: _count(d, "schedule_b", "vup"),
        "gad_drawings": lambda d: _sheets(d, "gad_drawings", {"vup"})}),
    ("lvup", "Proposed structures", "Light vehicular underpasses (LVUP)", "no.", 0, "equal", ["CON-01", "DRG-03", "DRG-04"], {
        "dpr_main": lambda d: _kf(d, "lvup"), "schedule_b": lambda d: _count(d, "schedule_b", "lvup"),
        "gad_drawings": lambda d: _sheets(d, "gad_drawings", {"lvup"})}),
    ("pup", "Proposed structures", "Pedestrian underpasses (PUP)", "no.", 0, "equal", ["CON-01", "DRG-03", "DRG-04"], {
        "dpr_main": lambda d: _kf(d, "pup"), "schedule_b": lambda d: _count(d, "schedule_b", "pup"),
        "gad_drawings": lambda d: _sheets(d, "gad_drawings", {"pup"})}),
    ("box_culverts", "Proposed structures", "Box culverts", "no.", 0, "equal", ["CON-01"], {
        "dpr_main": lambda d: _kf(d, "box_culverts"),
        "schedule_b": lambda d: (lambda a, b: None if a is None and b is None else _cell(
            float((a or {}).get("value", 0) + (b or {}).get("value", 0)), ((a or {}).get("ev") or [None])[0],
            note="new box culverts plus box culverts to be reconstructed"))(
            _count(d, "schedule_b", "new_box_culverts"), _count(d, "schedule_b", "recon_culverts", where=lambda c: c.get("kind") == "Box"))}),
    ("pipe_culverts", "Proposed structures", "Pipe culverts (new)", "no.", 0, "equal", ["CON-01"], {
        "dpr_main": lambda d: _kf(d, "pipe_culverts"), "schedule_b": lambda d: _count(d, "schedule_b", "new_pipe_culverts")}),
    ("toll_plaza", "Proposed structures", "Toll plazas", "no.", 0, "equal", [], {
        "dpr_main": lambda d: _kf(d, "toll_plaza")}),
    *[(f"crust_{lay.lower().replace(' ', '_')}", "Pavement", f"{lay} thickness, main carriageway", "mm", 0, "floor", ["TEC-10"], {
        "dpr_main": (lambda L: lambda d: _crust(d, L, "dpr_main"))(lay), "schedule_b": (lambda L: lambda d: _crust(d, L, "schedule_b"))(lay)})
      for lay in ("BC", "DBM")],
    ("civil_cost", "Cost", "Total civil cost", "₹", 1.0, "equal", ["CST-02"], {
        "dpr_main": lambda d: _cost(d, "dpr_main", "civil"), "cost_estimate": lambda d: _cost(d, "cost_estimate", "civil")}),
    ("project_cost", "Cost", "Total estimated project cost (C)", "₹", 1.0, "equal", ["CST-02"], {
        "dpr_main": lambda d: _cost(d, "dpr_main", "C"), "cost_estimate": lambda d: _cost(d, "cost_estimate", "C")}),
]


def _status(cells: dict, tol: float, compare: str):
    ranges = {k: c["range"] for k, c in cells.items() if c and c.get("range")}
    if ranges and compare == "equal":
        points = {k: c["value"] for k, c in cells.items() if c and not c.get("range")}
        if not points:
            return ("single" if len(ranges) == 1 else "agree"), [], None
        out = [k for k, (lo, hi) in ranges.items() if any(not (lo - tol <= v <= hi + tol) for v in points.values())]
        rest, odd, spread = _status({k: cells[k] for k in points}, tol, compare)
        if rest == "single":
            rest = "agree"
        return ("conflict" if out or rest == "conflict" else "agree"), out + odd, spread
    stated = {k: c["value"] for k, c in cells.items() if c}
    if len(stated) < 2:
        return ("single" if stated else "missing"), [], None
    if compare == "floor":
        floor = stated.get("schedule_b")
        if floor is None:
            return "agree", [], None
        bad = [k for k, v in stated.items() if k != "schedule_b" and v < floor - tol]
        return ("conflict" if bad else "agree"), bad, (min(stated.values()) - floor if bad else 0)
    vals = list(stated.values())
    spread = max(vals) - min(vals)
    if spread <= tol:
        return "agree", [], spread
    # the odd ones out: documents whose value differs from the most common one
    # with no majority (two documents, or every value different) none can be called the odd one out
    common, n = Counter(vals).most_common(1)[0]
    if n == 1:
        return "conflict", list(stated), spread
    return "conflict", [k for k, v in stated.items() if abs(v - common) > tol], spread


def build_matrix(data: dict) -> dict:
    """data: the review's `extracted` dict (document role → extracted values)"""
    rows = []
    for key, group, label, unit, tol, compare, covered, getters in ROWS:
        cells = {}
        for col, fn in getters.items():
            try:
                cells[col] = fn(data)
            except (KeyError, TypeError, ValueError, IndexError):
                cells[col] = None
        status, odd, spread = _status(cells, tol, compare)
        rows.append({"key": key, "group": group, "label": label, "unit": unit, "tolerance": tol, "compare": compare,
                     "covered_by": covered, "status": status, "odd": odd, "spread": spread,
                     "cells": {c: v for c, v in cells.items() if v}, "sources": list(getters)})
    present = [c for c in COLUMNS if isinstance(data.get(c), dict) and data.get(c)]
    cols = [{"role": c, "label": SHORT[c], "title": DOC_ROLES.get(c, c), "present": c in present,
             "stated": sum(1 for r in rows if c in r["cells"])} for c in COLUMNS]
    counts = Counter(r["status"] for r in rows)
    compared = counts["agree"] + counts["conflict"]
    return {"columns": cols, "groups": GROUPS, "rows": rows,
            "summary": {"parameters": len(rows), "compared": compared, "conflicts": counts["conflict"], "agree": counts["agree"],
                        "single": counts["single"], "missing": counts["missing"],
                        "cells": sum(len(r["cells"]) for r in rows), "documents": len(present)}}


def link_observations(matrix: dict, observations: list[dict]) -> dict:
    """attach to each row the ids of the observations already raised about it"""
    import re
    for r in matrix["rows"]:
        pat = MATCH.get(r["key"])
        r["obs"] = [] if r["status"] != "conflict" else [o["id"] for o in observations
                    if o["rule_id"] == "CON-08" and r["label"] in o["title"]
                    or (o["rule_id"] in r["covered_by"] and pat and re.search(pat, o["title"], re.I))]
    return matrix


def describe(row: dict) -> str:
    """one plain sentence naming every document's value; built from the cells only"""
    parts = [f"{SHORT[c]} {cell['display']}{'' if row['unit'] in ('ch', '₹') else ' ' + row['unit']}" for c, cell in row["cells"].items()]
    return "; ".join(parts)
