"""Drawing sheets to structured values, each with the box it was read from.

A sheet's text comes from the PDF's own text layer or, for a scan, from local OCR; the same parser reads both. A value the
parser cannot find stays None: nothing is guessed, and the rules skip it.
"""
from __future__ import annotations

import re
from pathlib import Path

import pymupdf

from ..ingest.chainage import parse_ch
from ..ingest.pdfdoc import _clean
from . import ocr

KIND_RULES = [
    ("tcs", r"TYPICAL CROSS[\s-]*SECTION|\bTCS\s*-?\s*\d"), ("lvup", r"\bLVUP\b|LIGHT VEHICULAR UNDER"), ("svup", r"\bSVUP\b|SMALL\w* VEHICULAR UNDER"),
    ("pup", r"\bPUP\b|PEDESTRIAN UNDER|CATTLE"), ("vup", r"\bVUP\b|VEHICULAR UNDER"), ("flyover", r"FLY\s?-?OVER|GRADE SEPARATOR"),
    ("major_bridge", r"MAJOR BRIDGE"), ("minor_bridge", r"MINOR BRIDGE"),
]
KIND_LABEL = {"flyover": "Flyover", "major_bridge": "Major bridge", "minor_bridge": "Minor bridge", "vup": "VUP", "lvup": "LVUP",
              "svup": "SVUP", "pup": "PUP", "tcs": "Typical cross section"}
# title-block field: (its label, what its value must look like)
FIELDS = {
    "drawing_no": (r"(?:DRAWING|DRG\.?|DWG\.?)\s*(?:NO|NUMBER)\b\.?", r"[A-Z0-9][\w./\\-]{2,}"),
    "title": (r"(?:DRAWING\s*|DRG\.?\s*)?TITLE", r".{3,}"),
    "revision": (r"REV(?:ISION)?\b\.?(?:\s*NO\.?)?", r"R?-?\s?\w{1,2}"),
    "scale": (r"SCALE", r"1\s*:\s*\d+|N\.?T\.?S\.?|AS SHOWN"),
    "chainage": (r"(?:DESIGN\s*)?(?:CHAINAGE|CH\.)", r".*\d\s*\+\s*\d{3}.*"),
    "structure_id": (r"(?:STRUCTURE|STR\.?)\s*(?:ID|NO\.?)", r"[A-Z]{2,4}[\s-]?\d{1,3}[A-Z]?"),
    "date": (r"DATE", r"\d{1,2}[-./ ](?:\d{1,2}|[A-Z]{3})[-./ ]\d{2,4}"),
    "consultant": (r"(?:DESIGN\s*)?CONSULTANTS?", r".{3,}"),
}
ANY_LABEL = re.compile("|".join(rf"^(?:{lab})\s*:?\s*$|^(?:{lab})\s*:" for lab, _ in FIELDS.values()), re.I)
DIM = re.compile(r"\d{1,4}\.\d{2,3}")
SPAN = re.compile(r"(\d{1,2})\s*[xX×]\s*(\d{1,3}(?:\.\d+)?)")


def page_type(page) -> dict:
    """text, table, drawing or scanned, from the amount of text, line work and picture on the page"""
    chars = len(page.get_text().strip())
    area = abs(page.rect) or 1
    image = min(1.0, sum(abs(pymupdf.Rect(i["bbox"]) & page.rect) for i in page.get_image_info()) / area)
    segs = straight = 0
    for d in page.get_drawings():
        for it in d["items"]:
            segs += 1
            straight += it[0] == "re" or (it[0] == "l" and (abs(it[1].x - it[2].x) < 0.5 or abs(it[1].y - it[2].y) < 0.5))
    if chars < 50 and image > 0.5:
        t = "scanned"
    elif segs >= 20 and straight / segs > 0.98 and chars / segs > 5:
        t = "table"
    elif segs >= 40 and chars / segs < 25:
        t = "drawing"
    else:
        t = "text"
    return {"type": t, "chars": chars, "segments": segs, "image_share": round(image, 2)}


def _lines(page) -> list[dict]:
    out = []
    for b in page.get_text("dict")["blocks"]:
        for ln in b.get("lines", []):
            t = _clean("".join(s["text"] for s in ln["spans"]))
            if t:
                out.append({"text": t, "bbox": [round(v, 1) for v in ln["bbox"]], "conf": 0.98})
    return out


def _title_block(lines: list[dict]) -> dict:
    """label → value: on the same line after a colon, else the nearest line to the right, else the nearest below"""
    out = {}
    for key, (lab, shape) in FIELDS.items():
        rx, ok = re.compile(rf"^(?:{lab})\s*(:?)\s*(.*)$", re.I), re.compile(rf"^(?:{shape})$", re.I)
        for ln in lines:
            m = rx.match(ln["text"])
            if not m:
                continue
            if m.group(2):
                if m.group(1) and ok.match(m.group(2).strip()):
                    out[key] = {"value": m.group(2).strip(), "bbox": ln["bbox"], "conf": ln["conf"]}
                    break
                continue
            x0, y0, x1, y1 = ln["bbox"]
            h = max(6.0, y1 - y0)
            best = None
            for c in lines:
                if c is ln or ANY_LABEL.match(c["text"]):
                    continue
                a0, b0, _, b1 = c["bbox"]
                mid = (b0 + b1) / 2
                if y0 - 2 <= mid <= y1 + 2 and 0 <= a0 - x1 < 160:
                    d = a0 - x1
                elif abs(a0 - x0) < 25 and 0 < mid - y1 < 3.5 * h:
                    d = 200 + mid - y1
                else:
                    continue
                if best is None or d < best[0]:
                    best = (d, c)
            if best and ok.match(best[1]["text"]):
                c = best[1]
                out[key] = {"value": c["text"], "bbox": c["bbox"], "conf": c["conf"]}
                break
    if re.fullmatch(r"R-?O", out.get("revision", {}).get("value", ""), re.I):      # OCR reads the zero of R0 as a letter
        out["revision"]["value"] = out["revision"]["value"][:-1] + "0"
    return out


def _first(lines, pattern, conv=float):
    rx = re.compile(pattern, re.I)
    for ln in lines:
        m = rx.search(ln["text"])
        if m:
            return {"value": conv(m.group(1)), "bbox": ln["bbox"], "conf": ln["conf"]}
    return None


def _chains(lines: list[dict]) -> list[list[dict]]:
    """rows of bare dimensions on one level, left to right"""
    dims = sorted(({**ln, "value": float(ln["text"])} for ln in lines if DIM.fullmatch(ln["text"])), key=lambda d: d["bbox"][1])
    rows: list[list[dict]] = []
    for d in dims:
        if rows and abs(rows[-1][0]["bbox"][1] - d["bbox"][1]) < 4:
            rows[-1].append(d)
        else:
            rows.append([d])
    return [sorted(r, key=lambda d: d["bbox"][0]) for r in rows]


def _gad(lines: list[dict]) -> dict:
    g = {}
    for ln in lines:
        if re.search(r"SPAN", ln["text"], re.I) and (sp := SPAN.findall(ln["text"])):
            g["spans"] = {"value": [[int(n), float(s)] for n, s in sp], "bbox": ln["bbox"], "conf": ln["conf"]}
            break
    g["overall"] = _first(lines, r"(?:OVERALL|TOTAL)\s*LENGTH\s*[=:]?\s*(\d+\.\d+|\d+)")
    g["deck_width"] = _first(lines, r"(?:DECK|CARRIAGEWAY|ROADWAY)\s*WIDTH\s*[=:]?\s*(\d+\.\d+|\d+)")
    g["clearance"] = _first(lines, r"VERTICAL\s*CLEARANCE\s*[=:]?\s*(\d+\.\d+|\d+)")
    g["skew"] = _first(lines, r"SKEW(?:\s*ANGLE)?\s*[=:]?\s*(\d+(?:\.\d+)?)")
    g["deck_level"] = _first(lines, r"\bRL\s*[=:]?\s*(\d+\.\d+)")
    g["foundation"] = _first(lines, r"FOUNDATION\s*TYPE\s*[=:]?\s*(OPEN|PILE|WELL|RAFT)", lambda s: s.upper())
    sp = g.get("spans")
    if sp:      # the dimension chain that has one dimension per span
        n = sum(a for a, _ in sp["value"])
        c = next((c for c in _chains(lines) if len(c) == n and all(abs(d["value"] - max(s for _, s in sp["value"])) < 10 for d in c)), None)
        if c:
            g["chain"] = {"value": round(sum(d["value"] for d in c), 3), "parts": [d["value"] for d in c], "conf": min(d["conf"] for d in c),
                          "bbox": [c[0]["bbox"][0], min(d["bbox"][1] for d in c), c[-1]["bbox"][2], max(d["bbox"][3] for d in c)]}
    return {k: v for k, v in g.items() if v}


def _tcs(lines: list[dict]) -> dict:
    out = {}
    for ln in lines:
        if m := re.search(r"TCS\s*-?\s*(\d+[A-Z]?)\b", ln["text"], re.I):
            out["tcs"] = {"value": f"TCS-{m.group(1).upper()}", "bbox": ln["bbox"], "conf": ln["conf"]}
            break
    whole = " ".join(ln["text"] for ln in lines).upper()
    out["setting"] = "open" if "OPEN COUNTRY" in whole else "builtup" if "BUILT-UP" in whole or "BUILT UP" in whole else None
    # each dimension belongs to the label centred under it
    paved, median, boxes, conf = 0.0, None, [], 1.0
    seen_cw = 0
    for c in _chains(lines):
        if len(c) < 3:
            continue
        for d in c:
            x = (d["bbox"][0] + d["bbox"][2]) / 2
            lab = next((ln["text"].upper() for ln in lines if 0 < ln["bbox"][1] - d["bbox"][1] < 45 and abs((ln["bbox"][0] + ln["bbox"][2]) / 2 - x) < 12
                        and not DIM.fullmatch(ln["text"])), "")
            if "MEDIAN" in lab:
                median = {"value": d["value"], "bbox": d["bbox"], "conf": d["conf"]}
            elif "CARRIAGEWAY" in lab or "PAVED SHOULDER" in lab:
                seen_cw += "CARRIAGEWAY" in lab
                paved += d["value"]
                boxes.append(d["bbox"])
                conf = min(conf, d["conf"])
            else:
                seen_cw = -9       # a part we cannot name: the total would be wrong
        break
    if seen_cw == 2:
        out["paved_width"] = {"value": round(paved, 3), "boxes": boxes, "conf": conf}
    if median:
        out["median"] = median
    return out


def _index_rows(lines: list[dict]) -> list[dict]:
    """rows of a drawing list, under the columns its header names"""
    head = {}
    for ln in lines:
        t = ln["text"].upper().rstrip(".")
        k = ("no" if re.fullmatch(r"(DRAWING|DRG\.?|DWG\.?) ?NO", t) else "title" if t in ("TITLE", "DESCRIPTION", "DRAWING TITLE")
             else "ch" if t in ("CHAINAGE", "CH") else "rev" if t in ("REV", "REVISION", "REV. NO") else None)
        if k:
            head.setdefault(k, ln)
    if "no" not in head:
        return []
    out = []
    for ln in sorted(lines, key=lambda x: x["bbox"][1]):
        if ln["bbox"][1] <= head["no"]["bbox"][3] or abs(ln["bbox"][0] - head["no"]["bbox"][0]) > 12 or not re.search(r"\d", ln["text"]) or " " in ln["text"]:
            continue
        cells = {k: next((c for c in lines if abs(c["bbox"][1] - ln["bbox"][1]) < 4 and abs(c["bbox"][0] - h["bbox"][0]) < 12), None) for k, h in head.items()}
        val = lambda k: cells[k]["text"] if cells.get(k) else None     # noqa: E731
        out.append({"drawing_no": ln["text"], "title": val("title"), "ch": parse_ch(val("ch") or val("title")), "revision": val("rev"),
                    "boxes": [c["bbox"] for c in cells.values() if c]})
    return out


def read_drawings(path: Path, role: str) -> dict:
    """{"sheets": [...], "index": [...], "ocr": ...} for one drawings file"""
    doc = pymupdf.open(path)
    sheets, index, note = [], [], None
    for pno, page in enumerate(doc, 1):
        pt = page_type(page)

        def ev(boxes, table, text, label=None, value=None):
            return {"doc": role, "doc_title": path.stem, "file": path.name, "page": pno, "table": table, "row_text": text,
                    "boxes": [[pno, *b] for b in boxes if b], "label": label, "value": value}

        source, lines, error = "vector", [], None
        if pt["type"] == "scanned":
            source = "ocr"
            if ocr.available():
                try:
                    lines = ocr.ocr_lines(page)
                except Exception as e:
                    error = f"{type(e).__name__}: {e}"
            else:
                error = note = ocr.HELP
        else:
            lines = _lines(page)
        whole = " ".join(ln["text"] for ln in lines)
        if re.search(r"(LIST|INDEX|SCHEDULE) OF DRAWINGS|DRAWING (LIST|INDEX)", whole, re.I):
            for x in _index_rows(lines):
                index.append({**{k: v for k, v in x.items() if k != "boxes"},
                              "ev": ev(x["boxes"], "List of drawings", " | ".join(str(x[k]) for k in ("drawing_no", "title", "revision") if x[k]))})
            sheets.append({"page": pno, "page_type": pt["type"], "source": source, "kind": "index", "status": "read", "confidence": 0.98, "fields": {}, "ev": ev([], "List of drawings", "")})
            continue
        tb = _title_block(lines)
        title = tb.get("title", {}).get("value", "")
        kind = next((k for k, rx in KIND_RULES if re.search(rx, title, re.I)), None) or next((k for k, rx in KIND_RULES if re.search(rx, whole, re.I)), None)
        f = dict(tb)
        if kind == "tcs":
            f.update(_tcs(lines))
        elif kind:
            f.update(_gad(lines))
        ch = parse_ch(tb.get("chainage", {}).get("value"))
        if ch is None and kind != "tcs":      # else from the sheet's heading
            h = _first(lines, r"AT\s*(?:CH|CHAINAGE|KM)\.?\s*(\d{1,3}\s*\+\s*\d{3})", str)
            if h:
                ch, f["chainage"] = parse_ch(h["value"]), h
        setting = f.pop("setting", None)
        fields = {}
        for k, v in f.items():
            boxes = v.get("boxes") or [v["bbox"]]
            name = k.replace("_", " ")
            text = " + ".join(f"{n} x {x:g} m" for n, x in v["value"]) if k == "spans" else str(v["value"])
            fields[k] = {"value": v["value"], "conf": round(v["conf"], 2), **({"parts": v["parts"]} if "parts" in v else {}),
                         "ev": ev(boxes, f"{tb.get('drawing_no', {}).get('value') or f'Sheet {pno}'} · {name}", text, value=text)}
        useful = kind is not None and (ch is not None or kind == "tcs")
        sheets.append({"page": pno, "page_type": pt["type"], "source": source, "kind": kind, "kind_label": KIND_LABEL.get(kind), "ch": ch, "setting": setting,
                       "status": "read" if useful else "unread", "error": error, "confidence": round(sum(v["conf"] for v in fields.values()) / len(fields), 2) if fields else 0.0,
                       "fields": fields, "ev": ev([], tb.get("drawing_no", {}).get("value") or f"Sheet {pno}", title)})
    doc.close()
    return {"sheets": sheets, "index": index, "ocr_note": note}
