"""Extractors for the DPR main report, pavement & traffic reports, cost workbook,
curve reports (HCR/VCR) and design alignment KML."""
from __future__ import annotations

import re
import zipfile
from pathlib import Path

import openpyxl

from .boq import extract_boq
from ..ingest.chainage import parse_ch
from ..ingest.pdfdoc import PdfDoc
from .base import atoms, ev, num, section


def _tev(doc: PdfDoc, page: int, table: str, text: str, search: str | None = None) -> dict:
    return {"doc": doc.role, "doc_title": doc.title, "file": doc.path.name, "page": page, "table": table,
            "row_text": re.sub(r"\s+", " ", text)[:300], "boxes": [], "search": search}


INR = re.compile(r"Rs\.?\s*([\d,]+)")


def _inr(s: str) -> float | None:
    m = INR.search(s or "")
    return float(m.group(1).replace(",", "")) if m else None


# --------------------------------------------------------------------------- DPR main report
def extract_dpr_main(doc: PdfDoc) -> dict:
    out: dict = {"doc": doc.role}
    # Table 6-2 key features
    s, e = section(doc, r"^Table 6-2 Key Features", r"^Figure 6\.1|^6\.2\.", last=True)
    feats = {}
    ats = atoms(doc.tokens[s:e])
    keys = {"Road Length": "road_length", "Design Speed": "design_speed", "Curve Improvements": "curve_improvements",
            "Major Bridges": "major_bridges", "Minor Bridges": "minor_bridges", "VUP": "vup", "LVUP": "lvup", "PUP": "pup",
            "Box Culverts": "box_culverts", "Pipe Culverts": "pipe_culverts", "Flyovers": "flyovers", "Toll Plaza": "toll_plaza",
            "Realignment": "realignment", "Greenfield Bypass": "bypass"}
    for i, a in enumerate(ats):
        if a.text in keys and i + 1 < len(ats):
            nxt = ats[i + 1].text
            feats[keys[a.text]] = {"raw": nxt, "value": num(nxt), "ev": ev(doc, "DPR Table 6-2 Key Features of Proposed Alignment", ats[i - 1:i + 2])}
            rng = re.match(r"\s*(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)", nxt)
            if rng:     # a stated range, e.g. "80-100 kmph": keep both ends, not just the first number
                feats[keys[a.text]].update(lo=float(rng.group(1)), hi=float(rng.group(2)))
        if a.text.startswith("Total Length of Realignment") and i + 2 < len(ats):
            v = next((x for x in ats[i + 1:i + 4] if re.search(r"\d+\.\d+\s*km", x.text)), None)
            if v:
                feats["realign_bypass_total"] = {"raw": v.text, "value": num(v.text), "ev": ev(doc, "DPR Table 6-2 Key Features", [a, v])}
    out["key_features"] = feats

    # Lane configuration table 6-3 (end chainage & PCU)
    r = doc.search_text(r"Table 6-3 Lane Configuration[\s\S]{0,400}?(\d{1,3}\+\d{3})\s*\n\s*(\d{1,3}\+\d{3})\s*\n\s*([\d,]+)")
    if r:
        p, m = r[0]
        out["lane_config"] = {"from": parse_ch(m.group(1)), "to": parse_ch(m.group(2)), "pcu": float(m.group(3).replace(",", "")),
                              "ev": _tev(doc, p, "DPR Table 6-3 Lane Configuration", m.group(0)[-60:], m.group(2))}
    # MSA
    r = doc.search_text(r"Table 4-6 Projected Traffic Load[\s\S]{0,300}?HS-1\s*\n\s*([^\n]+)\n\s*([\d.]+)")
    if r:
        p, m = r[0]
        out["msa_computed"] = {"value": float(m.group(2)), "section": m.group(1).strip(), "ev": _tev(doc, p, "DPR Table 4-6 Projected traffic load (MSA)", m.group(0)[-80:], m.group(2))}
    r = doc.search_text(r"designed for (\d+) MSA traffic")
    if r:
        p, m = r[0]
        out["msa_design"] = {"value": float(m.group(1)), "ev": _tev(doc, p, "DPR §6.4 Design Traffic", m.group(0), m.group(0))}
    r = doc.search_text(r"designed for (\d+) years design life")
    if r:
        p, m = r[0]
        out["design_life"] = {"value": float(m.group(1)), "ev": _tev(doc, p, "DPR §6.4 Design Life", m.group(0), m.group(0))}
    r = doc.search_text(r"design CBR value for sub grade soil should be minimum ([\d.]+)%")
    if r:
        p, m = r[0]
        out["cbr_design"] = {"value": float(m.group(1)), "ev": _tev(doc, p, "DPR §11.1 Borrow Pits", m.group(0), m.group(1))}

    # Pavement composition Table 6-6 (flexible) & 6-7 (rigid)
    s, e = section(doc, r"^Table 6-6 Proposed Pavement Composition", r"^Table 6-7", last=True)
    flex = {}
    ats = atoms(doc.tokens[s:e])
    for i, a in enumerate(ats):
        if a.text in ("BC", "DBM", "Reinforced WMM", "GSB") and i + 2 < len(ats):
            flex[a.text] = {"mcw": num(ats[i + 1].text), "sr": num(ats[i + 2].text),
                            "ev": ev(doc, "DPR Table 6-6 Pavement composition (flexible)", ats[i:i + 3])}
        if a.text.startswith("(10% Effective CBR)") and i + 2 < len(ats):
            flex["Subgrade"] = {"mcw": num(ats[i + 1].text), "sr": num(ats[i + 2].text), "ev": ev(doc, "DPR Table 6-6", ats[i - 1:i + 3])}
    out["pavement_flexible"] = flex
    s, e = section(doc, r"^Table 6-7 Proposed Pavement Composition", r"^Note: The geogrid", last=True)
    rig = {}
    ats = atoms(doc.tokens[s:e])
    for i, a in enumerate(ats):
        for lab, key in (("(PQC) (M-40)", "PQC"), ("(DLC) (M-10)", "DLC"), ("GSB", "GSB")):
            if a.text == lab and i + 2 < len(ats):
                rig[key] = {"mcw": num(ats[i + 1].text), "sr": num(ats[i + 2].text), "ev": ev(doc, "DPR Table 6-7 Pavement composition (rigid)", ats[i - 1:i + 3])}
    out["pavement_rigid"] = rig

    # Cost abstract
    s, e = section(doc, r"Sub Estimate No\. 1\b", r"^11\.\s*$|^11\. Material")
    ats = atoms(doc.tokens[max(0, s - 2):e])
    subs = {}
    totals = {}
    for i, a in enumerate(ats):
        m = re.match(r"^Sub Estimate No\. (\w+)\s*:\s*(.+)$", a.text)
        if m and i + 1 < len(ats):
            # amount may be on the next 1-2 atoms
            amt = None
            label = m.group(2)
            for x in ats[i + 1:i + 3]:
                if _inr(x.text):
                    amt = _inr(x.text)
                    break
                label += " " + x.text
            subs[m.group(1)] = {"label": label.strip(), "amount": amt, "ev": ev(doc, "DPR §10 Cost Abstract — sub-estimates", ats[i:i + 2])}
        for lab, key in (("Total Civil Cost:", "civil"), ("Labour Cess @ 1%", "cess"), ("Utility Shifting Excl GST", "utility"),
                         ("Total Civil Cost incl. labour cess & utility shifting:", "A"), ("GST @ 18% on Civil Cost", "gst"),
                         ("Total Estimated Civil Construction Cost with GST (A+i):", "B"),
                         ("IC & Pre-Operative expenses @ 1% on (A):", "ic"),
                         ("Financing Cost @ 1.5% on Debt (70% of (A)):", "fin"),
                         ("Interest during Construction @ 10.13% p.a. on Debt:", "idc"),
                         ("Total Estimated Project Cost (A+ii+iii+iv):", "C"), ("Contingencies @ 1% on (A):", "cont"),
                         ("Price Escalation @ 2.5% p.a. on (A):", "esc"), ("Supervision Charges @ 1% on (A):", "sup"),
                         ("O&M @ 2.5% of (A) with GST", "om"), ("Total Centages (v+vi+vii+viii):", "D"),
                         ("Pre-Construction Activities Cost (ix+x+xi):", "E"), ("Total Project Cost (B+C+D+E):", "TPC"),
                         ("Cost of Forest Clearance and Compensatory Afforestation (Lump", "forest"),
                         ("Cost of Land Acquisition (Lump Provision)  :", "la"), ("Cost of Land Acquisition (Lump Provision) :", "la"),
                         ("Cost for Environmental Mitigation Measures", "env")):
            if a.text.strip() == lab.strip() or (key == "forest" and a.text.startswith(lab)):
                for x in ats[i + 1:i + 4]:
                    if _inr(x.text):
                        totals[key] = {"label": lab.rstrip(":").strip(), "amount": _inr(x.text), "ev": ev(doc, "DPR §10 Cost Abstract", [a, x])}
                        break
    out["cost_subestimates"] = subs
    out["cost_totals"] = totals
    return out


# --------------------------------------------------------------------------- Pavement & traffic reports
def extract_pavement_report(doc: PdfDoc) -> dict:
    out: dict = {"doc": doc.role}
    for key, pat in (("msa", r"(\d+(?:\.\d+)?)\s*MSA"), ("cbr", r"CBR\s*(?:of|=)?\s*(\d+(?:\.\d+)?)\s*%")):
        hits = doc.search_text(pat)
        vals = []
        for p, m in hits[:200]:
            try:
                vals.append((float(m.group(1)), p, m.group(0)))
            except ValueError:
                pass
        out[key + "_mentions"] = [{"value": v, "page": p, "text": t} for v, p, t in vals[:60]]
    r = doc.search_text(r"(?:BC|Bituminous Concrete)[^\n]{0,30}\n?\s*(\d{2,3})\s*mm")
    out["bc_mentions"] = [{"value": float(m.group(1)), "page": p} for p, m in r[:30]]
    return out


def extract_traffic_report(doc: PdfDoc) -> dict:
    out: dict = {"doc": doc.role}
    r = doc.search_text(r"([\d,]{5,})\s*PCU")
    out["pcu_mentions"] = [{"value": float(m.group(1).replace(",", "")), "page": p} for p, m in r[:60]]
    return out


# --------------------------------------------------------------------------- Cost workbook
FOREIGN_HINT = re.compile(r"\bAt\s+([A-Z][a-z]+(?:\s*(?:&|and)\s*[A-Z][a-z]+)*)\s+(?:Ponds?|Town|Village|Bypass|Lake|River)", re.U)


def extract_cost_workbook(path: Path) -> dict:
    out: dict = {"doc": "cost_estimate", "file": path.name}
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    wbf = openpyxl.load_workbook(path, data_only=False, read_only=True)

    def cev(sheet, row, col_letter_or_text, text):
        return {"doc": "cost_estimate", "doc_title": path.stem, "file": path.name, "page": None, "sheet": sheet,
                "cell": f"{col_letter_or_text}{row}", "table": f"Workbook sheet '{sheet}'", "row_text": str(text)[:300], "boxes": []}

    # Name of work
    ws = wb["RECAP (HAM)"]
    rows = list(ws.iter_rows(values_only=True))
    out["name_of_work"] = next((str(c) for r in rows[:3] for c in r if c and "Name of Work" in str(c)), None)
    subs = {}
    totals = {}
    for ri, r in enumerate(rows, start=1):
        cells = [c for c in r]
        desc = next((c for c in cells if isinstance(c, str) and len(c) > 4), None)
        if not desc:
            continue
        m = re.match(r"Sub Estimate No\. (\w+)\s*:\s*(.+)", desc)
        amt = next((c for c in cells if isinstance(c, (int, float)) and abs(c) > 1000), None)
        if m:
            subs[m.group(1)] = {"label": m.group(2).strip(), "amount": float(amt) if amt is not None else None,
                                "ev": cev("RECAP (HAM)", ri, "C", f"{desc} = {amt}")}
            continue
        for lab, key in (("Total Civil Cost:", "civil"), ("Labour Cess @ 1%", "cess"), ("Utility Shifting Excl GST", "utility"),
                         ("Total Civil Cost incl. labour cess & utility shifting:", "A"), ("GST @ 18% on Civil Cost", "gst"),
                         ("Total Estimated Civil Construction Cost with GST (A+i):", "B"),
                         ("IC & Pre-Operative expenses @ 1% on (A):", "ic"), ("Financing Cost @ 1.5% on Debt (70% of (A)):", "fin"),
                         ("Interest during Construction @ 10.13% p.a. on Debt:", "idc"), ("Total Estimated Project Cost (A+ii+iii+iv):", "C"),
                         ("Contingencies @ 1% on (A):", "cont"), ("Price Escalation @ 2.5% p.a. on (A):", "esc"),
                         ("Supervision Charges @ 1% on (A):", "sup"), ("O&M @ 2.5% of (A) with GST", "om"),
                         ("Total Centages (v+vi+vii+viii):", "D")):
            if desc.strip().startswith(lab.rstrip(":")) and key not in totals and amt is not None:
                totals[key] = {"label": lab.rstrip(":"), "amount": float(amt), "ev": cev("RECAP (HAM)", ri, "C", f"{desc} = {amt}")}
    out["subestimates"] = subs
    out["totals"] = totals

    # Formula integrity scan (#REF!, #N/A, #VALUE!, #DIV/0!) across all sheets
    errs = []
    foreign = []
    for ws in wb.worksheets:
        n = 0
        for row in ws.iter_rows():
            for c in row:
                v = c.value
                if isinstance(v, str):
                    if v.strip() in ("#REF!", "#N/A", "#VALUE!", "#DIV/0!", "#NAME?"):
                        n += 1
                        if n <= 6:
                            errs.append({"sheet": ws.title, "cell": c.coordinate, "value": v.strip()})
                    fm = FOREIGN_HINT.search(v)
                    if fm:
                        foreign.append({"sheet": ws.title, "cell": c.coordinate, "text": v.strip()[:160], "places": fm.group(1)})
        if n > 6:
            errs.append({"sheet": ws.title, "cell": "…", "value": f"+{n - 6} more", "count": n})
    out["formula_errors"] = errs
    out["foreign_refs"] = foreign
    out["sheets"] = wb.sheetnames
    out["boq"] = extract_boq(wb)
    out["measurements"] = extract_measurements(wb, cev)
    # Normative cost comparison sheet: escalation basis
    try:
        nrows = list(wb["Normative"].iter_rows(values_only=True))
        out["normative"] = {"pub_year": next((r[2] for r in nrows if r[0] and "Year of Publication" in str(r[0])), None),
                            "consider_year": next((r[2] for r in nrows if r[0] and "Year of Consideration" in str(r[0])), None),
                            "esc_rate": next((r[2] for r in nrows if r[0] and "Escalation per Year" in str(r[0])), None),
                            "esc_total": next((r[2] for r in nrows if r[0] and "Total Escalation" in str(r[0])), None)}
    except KeyError:
        pass
    return out


def extract_measurements(wb, cev) -> list[dict]:
    """measurement-book sheets: a header row with area, length and volume columns, one row per cross section"""
    out = []
    for ws in wb.worksheets:
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            continue
        head = [str(c or "").lower() for c in rows[0]]
        col = {k: next((i for i, h in enumerate(head) if h.startswith(k)), None) for k in ("chainage", "description", "area", "length", "volume")}
        if col["area"] is None or col["length"] is None or col["volume"] is None:
            continue
        L = lambda i: openpyxl.utils.get_column_letter(i + 1)       # noqa: E731
        items = []
        for ri, r in enumerate(rows[1:], start=2):
            g = lambda k: r[col[k]] if col[k] is not None and col[k] < len(r) else None   # noqa: E731
            a, n, v = g("area"), g("length"), g("volume")
            if a is None and v is None:
                continue
            num = lambda x: float(x) if isinstance(x, (int, float)) else None           # noqa: E731
            items.append({"row": ri, "ch": g("chainage"), "desc": g("description"), "area": num(a), "length": num(n), "volume": num(v),
                          "volume_raw": None if isinstance(v, (int, float)) else (str(v) if v is not None else None),
                          "ev": cev(ws.title, ri, L(col["volume"]), " | ".join(str(c) for c in r if c is not None))})
        if items:
            out.append({"sheet": ws.title, "items": items, "cols": {k: (L(i) if i is not None else None) for k, i in col.items()}})
    return out


# --------------------------------------------------------------------------- Curve reports
def _m(v) -> float | None:
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    m = re.match(r"\s*(-?[\d.]+)", str(v))
    return float(m.group(1)) if m else None


def extract_curve_report(path: Path) -> dict:
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    sh = {s.strip(): s for s in wb.sheetnames}
    hcr = []
    rows = list(wb[sh["HCR"]].iter_rows(min_row=4, values_only=True))
    for ri, r in enumerate(rows, start=4):
        if r[0] is None or not isinstance(r[0], (int, float)):
            continue
        typ = r[15]
        hcr.append({"sr": int(r[0]), "type": typ, "radius": _m(r[7]), "transition": _m(r[8]),
                    "start": parse_ch(r[9]), "end": parse_ch(r[10]), "hand": r[11], "speed": _m(r[12]),
                    "e": _m(r[13]), "widening": _m(r[14]), "length": _m(r[16]),
                    "ev": {"doc": "curve_report", "doc_title": path.stem, "file": path.name, "page": None, "sheet": "HCR", "cell": f"A{ri}",
                           "table": "Horizontal Alignment Report (HCR)", "row_text": " | ".join(str(x) for x in r[:17] if x not in (None, "")), "boxes": []}})
    vcr = []
    rows = list(wb[sh["VCR"]].iter_rows(min_row=1, values_only=True))
    for ri, r in enumerate(rows, start=1):
        if not isinstance(r[0], (int, float)):
            continue
        vals = [x for x in r if x is not None]
        rec = {"sr": int(r[0]), "pvi": parse_ch(r[1]), "elev": _m(r[2]), "g_in": _m(r[3]), "g_out": _m(r[4]),
               "A": _m(r[5]), "curve": r[6], "K": _m(r[7]), "speed": _m(r[8]), "sight": r[9], "L": _m(r[10]),
               "ev": {"doc": "curve_report", "doc_title": path.stem, "file": path.name, "page": None, "sheet": "VCR", "cell": f"A{ri}",
                      "table": "Vertical Profile Report (VCR)", "row_text": " | ".join(str(x) for x in vals[:11]), "boxes": []}}
        vcr.append(rec)
    kt = {}
    for r in wb[sh["K Values"]].iter_rows(min_row=2, values_only=True):
        if isinstance(r[0], (int, float)):
            kt[int(r[0])] = {"ssd": _m(r[1]), "isd": _m(r[2]), "osd": _m(r[3]), "hsd": _m(r[4])}
    terrain = next((str(r[2]) for r in wb[sh["HCR"]].iter_rows(min_row=1, max_row=1, values_only=True) if len(r) > 2), None)
    return {"doc": "curve_report", "file": path.name, "hcr": hcr, "vcr": vcr, "k_table": kt, "terrain": terrain}


# --------------------------------------------------------------------------- Alignment KML / KMZ
def extract_alignment(path: Path) -> dict:
    if path.suffix.lower() == ".kmz":
        with zipfile.ZipFile(path) as z:
            name = next(n for n in z.namelist() if n.lower().endswith(".kml"))
            txt = z.read(name).decode("utf-8", "ignore")
    else:
        txt = path.read_text("utf-8", "ignore")
    pts = []
    for m in re.finditer(r"<name>(\d{1,3}\+\d{3})</name>[\s\S]*?<coordinates>\s*([-\d.]+),([-\d.]+)", txt):
        pts.append({"ch": parse_ch(m.group(1)), "lon": float(m.group(2)), "lat": float(m.group(3))})
    pts.sort(key=lambda p: p["ch"])
    dedup = []
    for p in pts:
        if not dedup or p["ch"] != dedup[-1]["ch"]:
            dedup.append(p)
    return {"doc": "alignment_kml", "file": path.name, "points": dedup,
            "start": dedup[0]["ch"] if dedup else None, "end": dedup[-1]["ch"] if dedup else None}


ZONE = re.compile(r"seismic\s+zone\s*(?:[-:–]|is|of|no\.?)?\s*(II|III|IV|V|2|3|4|5)\b", re.I)
ZFAC = re.compile(r"(?:zone\s+factor|\bZ)\s*(?:\(\s*Z\s*\))?\s*[=:]\s*(0\.\d+)", re.I)
ROMAN = {"2": "II", "3": "III", "4": "IV", "5": "V"}


def seismic_statements(pages: list[str], role: str, title: str, file: str) -> list[dict]:
    """every 'seismic zone ...' statement on the pages, with a zone factor if one is given within 200 characters"""
    out = []
    for p, txt in enumerate(pages, start=1):
        for m in ZONE.finditer(txt):
            zone = ROMAN.get(m.group(1), m.group(1).upper())
            near = txt[max(0, m.start() - 200): m.end() + 200]
            z = ZFAC.search(near)
            snippet = re.sub(r"\s+", " ", near)[:300]
            out.append({"zone": zone, "z": float(z.group(1)) if z else None,
                        "ev": {"doc": role, "doc_title": title, "file": file, "page": p, "table": "Seismic zone", "row_text": snippet, "boxes": [], "search": m.group(0)}})
    return out
