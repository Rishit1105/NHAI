"""Extractors for the Concession/Contract technical schedules (A, B, D) and the TCS schedule.

Every extracted record carries an `ev` evidence dict (document, page, table, row text, bboxes).
"""
from __future__ import annotations

import re

from ..ingest.chainage import is_ch, parse_ch
from ..ingest.pdfdoc import PdfDoc
from .base import Atom, atoms, ev, num, section, serial_rows, strip_headers

SPAN_RE = re.compile(r"(\d+)\s*[xX×]\s*(\d+(?:\.\d+)?)")
TCS_RE = re.compile(r"TCS\s*-\s*\d+[A-Z]?", re.I)


def _join(row: list[Atom]) -> str:
    return " ".join(a.text for a in row)


def _spans(text: str) -> list[tuple[int, float]]:
    return [(int(n), float(s)) for n, s in SPAN_RE.findall(text)]


def _vals(row: list[Atom], start: int = 0) -> list[float | None]:
    """Numeric cells (or None for '-') after position `start`, skipping chainages & tokens."""
    out = []
    for a in row[start:]:
        t = a.text.strip()
        if is_ch(t):
            continue
        if t in ("-", "–", "Nil"):
            out.append(None)
        elif re.fullmatch(r"-?\d+(?:\.\d+)?", t.replace(",", "")):
            out.append(float(t.replace(",", "")))
    return out


# --------------------------------------------------------------------------- Schedule B
def extract_schedule_b(doc: PdfDoc) -> dict:
    out: dict = {"doc": doc.role}

    # Project extent from the annexure title
    m = doc.search_text(r"Design\s+Chainage\s+(\d{1,3}\+\d{3})\s*\n?\s*to\s+(\d{1,3}\+\d{3})")
    if m:
        p, mm = m[0]
        out["extent"] = {"from": parse_ch(mm.group(1)), "to": parse_ch(mm.group(2)),
                         "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": p,
                                "table": "Annexure-I title", "row_text": mm.group(0).replace("\n", " "), "boxes": []}}

    # Paved carriageway widths (1.1.1 / 1.1.2)
    for key, pat in (("paved_width_open", r"paved carriageway shall be ([\d.]+) metre for Four"),
                     ("paved_width_builtup", r"width of paved carriageway shall be ([\d.]+) metre")):
        r = doc.search_text(pat)
        if r:
            p, mm = r[0]
            out[key] = {"value": float(mm.group(1)), "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name,
                                                             "page": p, "table": "Clause 1.1 Width of Carriageway",
                                                             "row_text": mm.group(0), "boxes": [], "search": mm.group(1)}}
    r = doc.search_text(r"width of (?:the )?median including kerb\s*shyness/Edge strip shall be ([\d.]+)\s*m")
    if r:
        p, mm = r[0]
        out["median_width"] = {"value": float(mm.group(1)), "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": p,
                                                                     "table": "Clause 1.2.1 Width of Median", "row_text": mm.group(0), "boxes": [], "search": mm.group(1) + " m"}}
    r = doc.search_text(r"design speed of (\d+)\s*kmph in Plain")
    if r:
        p, mm = r[0]
        out["design_speed"] = {"value": float(mm.group(1)), "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": p,
                                                                     "table": "Clause 2.2 Design Speed", "row_text": mm.group(0), "boxes": [], "search": mm.group(0)[:40]}}

    # 2.3.1 deficiency stretches
    s, e = section(doc, r"^2\.3\.1", r"^2\.3\.2")
    defs = []
    for row in serial_rows(doc, s, e):
        c = [parse_ch(a.text) for a in row if is_ch(a.text)]
        if len(c) >= 2:
            txt = _join(row)
            sp = re.search(r"at\s+least\s+(\d+)\s*kmph", txt)
            defs.append({"sr": int(row[0].text), "from": c[0], "to": c[1], "type": "Sharp Curve" if "Sharp" in txt else txt,
                         "speed": float(sp.group(1)) if sp else None,
                         "ev": ev(doc, "Schedule B §2.3.1 Geometric deficiencies", row)})
    out["deficiencies"] = defs

    # 2.3.3 realignment
    s, e = section(doc, r"^2\.3\.3", r"^2\.3\.4")
    rea = []
    for row in serial_rows(doc, s, e):
        c = [parse_ch(a.text) for a in row if is_ch(a.text)]
        v = _vals(row, 1)
        if len(c) >= 4:
            rea.append({"sr": int(row[0].text), "ex_from": c[0], "ex_to": c[1], "from": c[2], "to": c[3],
                        "length_km": v[-1] if v else None, "ev": ev(doc, "Schedule B §2.3.3 Realignments", row)})
    out["realignments"] = rea

    # 2.3.4 bypass (serial followed by name)
    s, e = section(doc, r"^2\.3\.4", r"^2\.4\b")
    byp = []
    ats = strip_headers(atoms(doc.tokens[s:e]))
    for i, a in enumerate(ats):
        if a.text.isdigit() and i + 2 < len(ats) and not is_ch(ats[i + 1].text) and is_ch(ats[i + 2].text):
            row = ats[i:i + 7]
            c = [parse_ch(x.text) for x in row if is_ch(x.text)]
            v = _vals(row, 2)
            if len(c) >= 4:
                byp.append({"sr": int(a.text), "name": ats[i + 1].text, "ex_from": c[0], "ex_to": c[1], "from": c[2], "to": c[3],
                            "length_km": v[-1] if v else None, "ev": ev(doc, "Schedule B §2.3.4 Greenfield Bypass", row)})
    out["bypasses"] = byp

    # Underpass clearance table (2.6.2)
    s, e = section(doc, r"^2\.6\.2", r"^2\.7\b")
    clr = {}
    ats = atoms(doc.tokens[s:e])
    for i, a in enumerate(ats):
        for key, pat in (("VUP", r"^Vehicular Underpass \(VUP\)"), ("LVUP", r"^Light Vehicular"), ("SVUP", r"^Smaller Vehicular")):
            if re.search(pat, a.text) and i + 2 < len(ats):
                clr[key] = {"vertical": num(ats[i + 1].text), "horizontal": num(ats[i + 2].text),
                            "ev": ev(doc, "Schedule B §2.6.2 Clearance at underpasses", ats[i:i + 3])}
    out["underpass_clearances"] = clr

    # 2.8.2 service roads
    out["service_roads"] = _side_road_table(doc, r"^2\.8\.2", r"^2\.8\.3", "Schedule B §2.8.2 Service Roads")
    # 2.8.4 (a) slip roads
    out["slip_roads"] = _side_road_table(doc, r"^2\.8\.4", r"^\(b\) Connecting Road", "Schedule B §2.8.4(a) Slip Roads")
    out["connecting_roads"] = _side_road_table(doc, r"^\(b\) Connecting Road", r"^2\.8\.5", "Schedule B §2.8.4(b) Connecting Roads")
    out["separators"] = _side_road_table(doc, r"^2\.8\.5", r"^Separator Between RE wall", "Schedule B §2.8.5 Separators")

    # Stated totals for side-road tables
    out["stated_totals"] = {}
    for key, s_pat, e_pat in (("service_roads", r"^2\.8\.2", r"^2\.8\.3"), ("slip_roads", r"^2\.8\.4", r"^\(b\) Connecting"),
                              ("separators", r"^2\.8\.5", r"^Separator Between RE")):
        s, e = section(doc, s_pat, e_pat)
        ats = atoms(doc.tokens[s:e])
        for i, a in enumerate(ats):
            if re.match(r"^TOTAL|^Total \(m\)|^Total Length \(m\)", a.text) and i + 1 < len(ats) and num(ats[i + 1].text):
                out["stated_totals"][key] = {"value": num(ats[i + 1].text), "ev": ev(doc, f"Schedule B total — {key}", ats[i:i + 2])}

    # 2.9.x grade separated structures
    out["vup"] = _structure_table(doc, r"^2\.9\.2", r"^2\.9\.3", "VUP", "Schedule B §2.9.2 Vehicular Underpasses")
    out["lvup"] = _structure_table(doc, r"^2\.9\.3", r"^2\.9\.4", "LVUP", "Schedule B §2.9.3 Light Vehicular Underpasses")
    out["pup"] = _structure_table(doc, r"^2\.9\.5", r"^2\.9\.6", "PUP", "Schedule B §2.9.5 Cattle/Pedestrian Underpasses")
    out["flyovers"] = _flyovers(doc)

    # 2.10 TCS table
    s, e = section(doc, r"^2\.10 Typical Cross Section", r"^2\.11|^3\s+Intersections|^3\.1\b")
    out["tcs"] = _tcs_rows(doc, s, e, "Schedule B §2.10 Typical Cross Sections")

    # 5.x pavement
    out["pavement_min"] = _pavement_min(doc)
    r = doc.search_text(r"design traffic of minimum (\d+)\s*MSA")
    if r:
        p, mm = r[0]
        out["min_msa"] = {"value": float(mm.group(1)), "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": p,
                                                                "table": "Clause 5.2.2", "row_text": mm.group(0), "boxes": [], "search": mm.group(0)}}
    r = doc.search_text(r"minimum subgrade CBR of (\d+)%\s*and maximum\s*subgrade CBR of (\d+)%")
    if r:
        p, mm = r[0]
        out["cbr_range"] = {"min": float(mm.group(1)), "max": float(mm.group(2)), "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name,
                                                                                        "page": p, "table": "Clause 5.2.1", "row_text": mm.group(0).replace("\n", " "), "boxes": [], "search": "minimum subgrade CBR"}}
    s, e = section(doc, r"^5\.4\b", r"^5\.5\b")
    rec = []
    for row in serial_rows(doc, s, e):
        c = [parse_ch(a.text) for a in row if is_ch(a.text)]
        if len(c) >= 2:
            txt = _join(row)
            rec.append({"sr": int(row[0].text), "from": c[0], "to": c[1], "type": "Rigid" if "Rigid" in txt else "Flexible",
                        "tcs": (TCS_RE.search(txt).group(0).replace(" ", "") if TCS_RE.search(txt) else None),
                        "ev": ev(doc, "Schedule B §5.4 Reconstruction stretches", row)})
    out["reconstruction"] = rec
    r = doc.search_text(r"between design\s*chainage km (\d+\+\d+) to (\d+\+\d+)\s*\(LHS\)")
    rig = []
    for p, mm in doc.search_text(r"chainage km (\d+\+\d+) to (\d+\+\d+)\s*\((LHS|RHS)\)"):
        rig.append({"from": parse_ch(mm.group(1)), "to": parse_ch(mm.group(2)), "side": mm.group(3),
                    "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": p, "table": "Schedule B §5.3.1 rigid pavement stretches",
                           "row_text": mm.group(0).replace("\n", " "), "boxes": [], "search": mm.group(1)}})
    out["rigid_stretches"] = rig

    # Section 7 structures
    out["new_pipe_culverts"] = _culvert_list(doc, r"^7\.2\.2", r"^7\.2\.3", "Pipe", "Schedule B §7.2.2 New pipe culverts")
    out["new_box_culverts"] = _culvert_list(doc, r"^A\. Details of New Construction of Box Culverts", r"^7\.2\.6", "Box", "Schedule B §7.2.5 New box culverts")
    out["recon_culverts"] = _culvert_list(doc, r"^7\.2\.8 Reconstruction", r"^7\.2\.9", "Box", "Schedule B §7.2.8 Reconstructed culverts")
    out["recon_bridges"] = _bridge_list(doc, r"^7\.3\.1", r"^7\.3\.2", "Schedule B §7.3.1 Bridges reconstructed")
    out["new_major_bridges"] = _bridge_list(doc, r"^A\. Major Bridges \(Main", r"^B\. Minor Bridges \(Main", "Schedule B §7.3.2A New major bridges")
    out["new_minor_bridges"] = _bridge_list(doc, r"^B\. Minor Bridges \(Main", r"^Note:", "Schedule B §7.3.2B New minor bridges")
    return out


def _side_road_table(doc: PdfDoc, s_pat, e_pat, table) -> list[dict]:
    s, e = section(doc, s_pat, e_pat)
    rows = []
    if s < 0:
        return rows
    for row in serial_rows(doc, s, e):
        for k_, a_ in enumerate(row):
            if re.match(r"^(TOTAL|Total)|^Note", a_.text):
                row = row[:k_]
                break
        row = strip_headers(row)
        c = [(parse_ch(a.text), a) for a in row if is_ch(a.text)]
        if len(c) < 2:
            continue
        txt = _join(row)
        after = row[row.index(c[1][1]) + 1:]
        cells = []
        for a in after:
            t = a.text.strip()
            if t in ("-", "–"):
                cells.append(None)
            elif re.fullmatch(r"\d+(?:\.\d+)?", t):
                cells.append(float(t))
            elif re.match(r"^\d+(?:\.\d+)?\s*\((LHS|RHS)\)/?$", t):
                cells.append(float(re.match(r"\d+(?:\.\d+)?", t).group(0)))
            else:
                cells.append(t)
        # cut cells at the TCS/remark marker so trailing page numbers are not read as totals
        for k_, x in enumerate(cells):
            if isinstance(x, str) and (TCS_RE.search(x) or len(x) > 12):
                cells = cells[:k_ + 1]
                break
        nums_ = [x for x in cells]
        lhs = nums_[0] if len(nums_) > 0 and not isinstance(nums_[0], str) else None
        rhs = nums_[1] if len(nums_) > 1 and not isinstance(nums_[1], str) else None
        width = nums_[2] if len(nums_) > 2 and not isinstance(nums_[2], str) else None
        # remaining numeric (skipping a possible second width like 7.50 (RHS))
        rest = [x for x in nums_[3:] if isinstance(x, float)]
        total = rest[-1] if rest else None
        tcs = TCS_RE.search(txt)
        rows.append({"sr": int(row[0].text), "from": c[0][0], "to": c[1][0], "lhs": lhs, "rhs": rhs, "width": width,
                     "total": total, "tcs": tcs.group(0).replace(" ", "") if tcs else None,
                     "remarks": " ".join(x for x in cells if isinstance(x, str) and not TCS_RE.search(x)),
                     "ev": ev(doc, table, row)})
    return rows


def _structure_table(doc: PdfDoc, s_pat, e_pat, kind, table) -> list[dict]:
    s, e = section(doc, s_pat, e_pat)
    out = []
    if s < 0:
        return out
    for row in serial_rows(doc, s, e):
        txt = _join(row)
        ch = parse_ch(row[1].text)
        spans = _spans(txt)
        after_span = re.split(r"\d+\s*[xX]\s*\d+(?:\.\d+)?", txt, maxsplit=1)
        vc = None
        if len(after_span) > 1:
            m = re.search(r"(\d+(?:\.\d+)?)", after_span[1])
            vc = float(m.group(1)) if m else None
        widths = re.findall(r"\b(\d{2}\.\d{2})\b", txt)
        skew = re.search(r"(\d+)\s*[o°]", txt)
        out.append({"sr": int(row[0].text), "ch": ch, "kind": kind, "spans": spans,
                    "clear_span": sum(n * s_ for n, s_ in spans) if spans else None,
                    "vertical_clearance": vc, "roadway_width": float(widths[0]) if widths else None,
                    "skew": float(skew.group(1)) if skew else 0.0, "ev": ev(doc, table, row)})
    return out


def _flyovers(doc: PdfDoc) -> list[dict]:
    s, e = section(doc, r"^2\.9\.8 Flyovers", r"^Note:")
    out = []
    for row in serial_rows(doc, s, e):
        txt = _join(row)
        spans = _spans(txt)
        tcs = TCS_RE.search(txt)
        tail = TCS_RE.sub("", txt.split(row[1].text, 1)[-1])
        tail = re.sub(r"(\d+\s*[xX]\s*\d+(?:\.\d+)?\s*\+?\s*)+", " SPAN ", tail)
        after = tail.split("SPAN", 1)[-1]
        nums_ = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", after)]
        out.append({"sr": int(row[0].text), "ch": parse_ch(row[1].text), "spans": spans,
                    "span_sum": sum(n * s_ for n, s_ in spans), "stated_length": nums_[0] if nums_ else None,
                    "tcs": tcs.group(0).replace(" ", "") if tcs else None, "ev": ev(doc, "Schedule B §2.9.8 Flyovers", row)})
    return out


def _tcs_rows(doc: PdfDoc, s: int, e: int, table: str) -> list[dict]:
    out = []
    if s < 0:
        return out
    for row in serial_rows(doc, s, e):
        row = strip_headers(row)
        c = [parse_ch(a.text) for a in row if is_ch(a.text)]
        txt = _join(row)
        tcs = TCS_RE.search(txt)
        if len(c) < 2 or not tcs:
            continue
        ln = None
        for a in row:
            if re.fullmatch(r"\d+", a.text) and a is not row[0]:
                ln = float(a.text)
                break
        desc = re.split(r"\s+Note:|\s+\d+\s+Intersections", txt.split(tcs.group(0), 1)[-1])[0].strip()
        out.append({"sr": int(row[0].text), "from": c[0], "to": c[1], "length": ln, "tcs": tcs.group(0).replace(" ", "").upper(),
                    "desc": desc, "ev": ev(doc, table, row)})
    return out


def _pavement_min(doc: PdfDoc) -> dict:
    s, e = section(doc, r"^5\.3\.1 Main carriageway", r"^Additionally")
    layers = {}
    ats = atoms(doc.tokens[s:e])
    for i, a in enumerate(ats):
        if a.text in ("Subgrade", "GSB", "Reinforced WMM", "WMM", "DBM", "BC", "DLC", "PQC") and i + 1 < len(ats) and num(ats[i + 1].text):
            layers[a.text] = {"value": num(ats[i + 1].text), "ev": ev(doc, "Schedule B §5.3.1 Minimum crust (flexible)", ats[i:i + 2])}
    s2, e2 = section(doc, r"^Additionally, Main Carriageway", r"^5\.3\.2")
    rigid = {}
    ats = atoms(doc.tokens[s2:e2])
    for i, a in enumerate(ats):
        if a.text in ("Subgrade", "GSB", "DLC", "PQC") and i + 1 < len(ats) and num(ats[i + 1].text):
            rigid[a.text] = {"value": num(ats[i + 1].text), "ev": ev(doc, "Schedule B §5.3.1 Minimum crust (rigid MCW)", ats[i:i + 2])}
    return {"flexible": layers, "rigid": rigid}


def _culvert_list(doc: PdfDoc, s_pat, e_pat, kind, table) -> list[dict]:
    s, e = section(doc, s_pat, e_pat)
    out = []
    if s < 0:
        return out
    for row in serial_rows(doc, s, e):
        txt = _join(row)
        ch = parse_ch(row[1].text)
        if ch is None:
            continue
        sp = _spans(txt.replace(" x ", "x").replace("x ", "x"))
        k = "Pipe" if "Pipe" in txt else kind
        out.append({"sr": int(row[0].text), "ch": ch, "kind": k, "spans": sp,
                    "total_span": sum(n * s_ for n, s_ in sp) if sp else None, "ev": ev(doc, table, row)})
    return out


def _bridge_list(doc: PdfDoc, s_pat, e_pat, table) -> list[dict]:
    s, e = section(doc, s_pat, e_pat)
    out = []
    if s < 0:
        return out
    for row in serial_rows(doc, s, e):
        txt = _join(row)
        ch = parse_ch(row[1].text)
        if ch is None:
            continue
        # only the first span arrangement (deck widths like '2 x 12.775' follow)
        sp_all = _spans(re.sub(r"\s+", " ", txt))
        sp = sp_all[:1] if sp_all else []
        # multi-span arrangements written as '4x30 + 4x35'
        m = re.search(r"((?:\d+\s*[xX]\s*\d+(?:\.\d+)?\s*\+\s*)+\d+\s*[xX]\s*\d+(?:\.\d+)?)", txt)
        if m:
            sp = _spans(m.group(1))
        total = sum(n * s_ for n, s_ in sp) if sp else None
        out.append({"sr": int(row[0].text), "ch": ch, "spans": sp, "total_length": total, "ev": ev(doc, table, row)})
    return out


# --------------------------------------------------------------------------- Schedule A
def extract_schedule_a(doc: PdfDoc) -> dict:
    out: dict = {"doc": doc.role}
    r = doc.search_text(r"length of ([\d.]+) km \(from km (\d+/\d+) to km (\d+/\d+)\)")
    if r:
        p, mm = r[0]
        out["length_km"] = {"value": float(mm.group(1)), "from": parse_ch(mm.group(2).replace("/", "+")),
                            "to": parse_ch(mm.group(3).replace("/", "+")),
                            "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": p, "table": "Annex-I §1A Project Highway",
                                   "row_text": mm.group(0), "boxes": [], "search": mm.group(1) + " km"}}
    r = doc.search_text(r"([\d.]+)°\s*N\s*([\d.]+)°\s*E\s*and\s*\n?\s*([\d.]+)°\s*N\s*([\d.]+)°\s*E")
    if r:
        p, mm = r[0]
        out["endpoints"] = {"start": [float(mm.group(1)), float(mm.group(2))], "end": [float(mm.group(3)), float(mm.group(4))],
                            "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": p, "table": "Annex-I §1B Alignment",
                                   "row_text": mm.group(0).replace("\n", " "), "boxes": [], "search": mm.group(1)}}
    # Junctions
    s, e = section(doc, r"^C\. Details of connecting road", r"^2\. Land")
    jn = []
    for row in serial_rows(doc, s, e):
        txt = _join(row)
        jn.append({"sr": int(row[0].text), "ch": parse_ch(row[1].text), "text": txt,
                   "type": (re.search(r"(Cross|T-Junction|Y-Junction)", txt) or [None])[0],
                   "ev": ev(doc, "Schedule A Annex-I §1C Junctions", row)})
    out["junctions"] = jn
    # Land use, carriageway, ROW
    out["land_use"] = _range_len_table(doc, r"^2\. Land", r"^A\. Built-up", "Schedule A Annex-I §2 Land")
    out["carriageway"] = _range_len_table(doc, r"^3\. Carriageway", r"^4\. Major Bridges", "Schedule A Annex-I §3 Carriageway")
    out["row"] = _range_len_table(doc, r"^Right of Way \(RoW\)", r"^PROW is attached", "Schedule A Annex-II Right of Way")
    # Minor bridges list
    s, e = section(doc, r"^8\. Minor Bridges", r"^9\. Culverts")
    mb = []
    for row in serial_rows(doc, s, e):
        txt = _join(row)
        sp = _spans(txt)
        mb.append({"sr": int(row[0].text), "ch": parse_ch(row[1].text), "spans": sp,
                   "total_span": sum(n * s_ for n, s_ in sp) if sp else None, "ev": ev(doc, "Schedule A Annex-I §8 Minor Bridges", row)})
    out["minor_bridges"] = mb
    s, e = section(doc, r"^9\. Culverts", r"^10\. Total number")
    cv = []
    for row in serial_rows(doc, s, e):
        txt = _join(row)
        kind = "Box" if "Box" in txt else ("Pipe" if "Pipe" in txt else ("Slab" if "Slab" in txt else "?"))
        v = _vals(row, 2)
        cv.append({"sr": int(row[0].text), "ch": parse_ch(row[1].text), "kind": kind, "nos": v[0] if v else None,
                   "span": v[1] if len(v) > 1 else None, "syphon": "Syphon" in txt, "ev": ev(doc, "Schedule A Annex-I §9 Culverts", row)})
    out["culverts"] = cv
    # Major bridge
    s, e = section(doc, r"^4\. Major Bridges", r"^5\. Railway")
    txt = " ".join(t.text for t in doc.tokens[s:e])
    spans = re.findall(r"1\s*x\s*([\d.]+)", txt)
    river = re.search(r"(?:River\s+([A-Z]\w+)|([A-Z]\w+)\s+River)", txt)
    at = re.search(r"\b\d{1,3}\+\d{3}\b", txt)
    out["major_bridges"] = [{"name": (river[1] or river[2]) if river else None, "ch": parse_ch(at[0]) if at else None, "spans": [(1, float(x)) for x in spans],
                             "total_span": sum(float(x) for x in spans),
                             "ev": ev(doc, "Schedule A Annex-I §4 Major Bridges", atoms(doc.tokens[s:e])[:40])}] if spans else []
    # Totals table (10)
    s, e = section(doc, r"^10\. Total number of structures", r"^11\. Bus bays")
    ats = atoms(doc.tokens[s:e])
    totals = {}
    labels = {"Major Bridges": "major_bridges", "Railway Over Bridges": "rob", "Grade Separators": "grade_separators",
              "Minor Bridges": "minor_bridges", "Underpasses": "underpasses", "Box Culverts": "box_culverts",
              "Pipe Culverts": "pipe_culverts", "Slab Culverts": "slab_culverts", "Canal Syphon": "canal_syphon"}
    for i, a in enumerate(ats):
        for lab, key in labels.items():
            if lab in a.text and i + 1 < len(ats):
                v = ats[i + 1].text.strip()
                totals[key] = {"value": float(v) if v.isdigit() else 0.0, "ev": ev(doc, "Schedule A Annex-I §10 Total number of structures", ats[i - 1:i + 2])}
    out["structure_totals"] = totals
    return out


def _range_len_table(doc: PdfDoc, s_pat, e_pat, table) -> list[dict]:
    s, e = section(doc, s_pat, e_pat)
    out = []
    if s < 0:
        return out
    for row in serial_rows(doc, s, e):
        row = strip_headers(row)
        c = [parse_ch(a.text) for a in row if is_ch(a.text)]
        v = _vals(row, 1)
        if len(c) >= 2:
            out.append({"sr": int(row[0].text), "from": c[0], "to": c[1], "length": v[0] if v else None,
                        "values": v[1:], "text": _join(row), "ev": ev(doc, table, row)})
    return out


# --------------------------------------------------------------------------- TCS schedule (stand-alone)
def extract_tcs_schedule(doc: PdfDoc) -> dict:
    return {"doc": doc.role, "tcs": _tcs_rows(doc, 0, len(doc.tokens), "TCS Schedule (stand-alone)")}


# --------------------------------------------------------------------------- Schedule D
def extract_schedule_d(doc: PdfDoc) -> dict:
    out = {"doc": doc.role, "deviations": []}
    s, e = section(doc, r"^2\s*$|Deviations from the Manual", None)
    txt = " ".join(t.text for t in doc.tokens[s:min(e, s + 220)]) if s >= 0 else ""
    for m in re.finditer(r"\((i{1,3}|iv|v|vi{0,3})\)\s*(.+?)(?=\(\w{1,4}\)\s|$)", txt):
        out["deviations"].append({"no": m.group(1), "text": m.group(2)[:400],
                                  "ev": {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": doc.page_of(s),
                                         "table": "Schedule D §2 Deviations from the Manual", "row_text": m.group(2)[:200], "boxes": [],
                                         "search": m.group(2)[:30]}})
    out["mentions_80kmph"] = "80 kmph" in txt
    out["mentions_njcb"] = "New Jersey" in txt
    return out
