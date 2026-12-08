"""What happened to every page: what was read, what was extracted, what a check used, and what was left.

Nothing here is estimated. While the rules run, the extracted values are wrapped so that a value is marked when a rule reads
it. Each value carries the place it came from, so each line of a PDF page, and each row of a sheet, gets one status:

  finding    an observation points at it
  checked    a rule read the value
  extracted  a value was taken from it, but no rule reads that value
  read       the text was read; no value was taken
  failed     it should have been read and could not be
  unread     PRAMAAN has no reader for this kind of document
"""
from __future__ import annotations

from collections import defaultdict
from pathlib import Path

import openpyxl
import pymupdf

RANK = {"read": 0, "extracted": 1, "checked": 2, "finding": 3}
PDF_ROLES = {"schedule_a", "schedule_b", "schedule_d", "tcs_schedule", "dpr_main", "pavement_report", "traffic_report", "gad_drawings", "tcs_drawings"}
READ_ROLES = PDF_ROLES | {"cost_estimate", "curve_report", "alignment_kml"}
LOW = 0.8       # OCR confidence below which a value goes to the officer


class Tracked(dict):
    """a dict that remembers whether a rule read a value (not just the evidence) from it"""
    __slots__ = ("touched",)

    def __init__(self, *a):
        super().__init__(*a)
        self.touched = False

    def __getitem__(self, k):
        if k != "ev":
            self.touched = True
        return super().__getitem__(k)

    def get(self, k, default=None):
        if k != "ev":
            self.touched = True
        return super().get(k, default)


def track(x):
    if isinstance(x, dict):
        return Tracked({k: v if k == "ev" else track(v) for k, v in x.items()})
    return [track(v) for v in x] if isinstance(x, list) else x


def _rows(cell: str | None) -> set[int]:
    out = set()
    for c in (cell or "").split(","):
        d = "".join(ch for ch in c if ch.isdigit())
        if d:
            out.add(int(d))
    return out


def _marks(tracked: dict, observations: list[dict]) -> list[dict]:
    out = []

    def add(ev, status, value=None, conf=None, name=None):
        if isinstance(ev, dict) and ev.get("file"):
            out.append({"file": ev["file"], "page": ev.get("page"), "sheet": ev.get("sheet"), "rows": sorted(_rows(ev.get("cell"))), "boxes": [list(b[1:5]) for b in ev.get("boxes") or [] if int(b[0]) == ev.get("page")],
                        "search": ev.get("search"), "status": status, "table": ev.get("table"), "text": (ev.get("row_text") or "")[:120], "value": value, "conf": conf, "name": name})

    def walk(x, name=""):
        if isinstance(x, Tracked):
            if dict.__contains__(x, "ev"):
                add(dict.get(x, "ev"), "checked" if x.touched else "extracted", dict.get(x, "value"), dict.get(x, "conf"), name)
            for k, v in dict.items(x):
                if k != "ev":
                    walk(v, k)
        elif isinstance(x, list):
            for v in x:
                walk(v, name)

    for role, d in tracked.items():
        walk(d, role)
    ce = tracked.get("cost_estimate") or {}
    for b in dict.get(ce, "boq") or []:
        for it in dict.get(b, "items") or []:
            out.append({"file": dict.get(ce, "file"), "page": None, "sheet": dict.get(b, "sheet"), "rows": [dict.get(it, "row")], "boxes": [], "search": None, "status": "checked" if it.touched else "extracted",
                        "table": "Bill of quantities", "text": dict.get(it, "desc"), "value": None, "conf": None, "name": "boq"})
        t = dict.get(b, "total")
        if t:
            out.append({"file": dict.get(ce, "file"), "page": None, "sheet": dict.get(b, "sheet"), "rows": [dict.get(t, "row")], "boxes": [], "search": None, "status": "checked" if t.touched else "extracted",
                        "table": "Bill of quantities", "text": "Total", "value": None, "conf": None, "name": "boq"})
    for o in observations:
        for e in o["evidence"]:
            n = len(out)
            add(e, "finding", name=o["title"])
            for m in out[n:]:
                m["obs"] = o["id"]
    return out


def page_lines(page, marks: list[dict]) -> tuple[list[dict], list[dict]]:
    """(every line of the page with its status, marks whose place on the page could not be found)"""
    areas, lost = [], []
    for m in marks:
        rects = [pymupdf.Rect(b) for b in m["boxes"]]
        if not rects and m["search"]:
            rects = page.search_for(m["search"])[:3]
        if rects:
            areas += [(r, m) for r in rects]
        elif m["search"]:
            lost.append(m)
    out = []
    for b in page.get_text("dict")["blocks"]:
        for ln in b.get("lines", []):
            text = "".join(s["text"] for s in ln["spans"]).strip()
            if not text or min(abs(ln["dir"][0]), abs(ln["dir"][1])) > 0.1:      # nothing, or a diagonal watermark
                continue
            r = pymupdf.Rect(ln["bbox"])
            best, obs = "read", None
            for a, m in areas:
                hit = a & r
                if hit.is_empty or abs(hit) < 0.3 * min(abs(a), abs(r)):
                    continue
                if RANK[m["status"]] >= RANK[best]:
                    best, obs = m["status"], m.get("obs") or obs
            out.append({"box": [round(v, 1) for v in r], "text": text[:120], "status": best, "obs": obs if best == "finding" else None})
    if not out:     # a scan: the values OCR found are all there is to show
        out = [{"box": [round(v, 1) for v in r], "text": m["text"], "status": m["status"], "obs": m.get("obs")} for r, m in areas]
    return out, lost


def _tile(key, label, statuses: list[str], why=None) -> dict:
    n = {k: statuses.count(k) for k in RANK}
    s = why[0] if why else next((k for k in ("finding", "checked", "extracted", "read") if n[k]), "blank")
    return {"key": key, "label": label, "status": s, "units": len(statuses), **n, "note": why[1] if why else None}


def build(files: list[dict], data: dict, tracked: dict, observations: list[dict]) -> dict:
    marks = _marks(tracked, observations)
    by = defaultdict(list)
    for m in marks:
        by[(m["file"], m["page"] if m["sheet"] is None else m["sheet"])].append(m)
    docs, queue = [], []
    sheets = {(s["ev"]["file"], s["page"]): s for role in ("gad_drawings", "tcs_drawings") for s in (data.get(role) or {}).get("sheets", [])}

    def ask(kind, f, what, page=None, sheet=None, conf=None, cell=None, boxes=None):
        queue.append({"kind": kind, "file": f["file"], "page": page, "sheet": sheet, "cell": cell, "what": what, "conf": conf, "boxes": boxes or []})

    for f in files:
        path, role = Path(f["path"]), f["role"]
        bad = ("failed", f["error"]) if f.get("error") else ("unread", "PRAMAAN has no reader for this kind of document") if role not in READ_ROLES else None
        tiles = []
        if bad:
            ask(bad[0], f, f.get("error") or f"{f['role_label']}: {bad[1]}")
        try:
            if path.suffix.lower() == ".pdf":
                with pymupdf.open(path) as doc:
                    for n, page in enumerate(doc, 1):
                        lines, lost = page_lines(page, by[(f["file"], n)])
                        why, s = bad, sheets.get((f["file"], n))
                        if not why and s and s["status"] == "unread":
                            why = ("failed", s.get("error") or "The structure and chainage could not be read")
                        elif not why and not lines and page.get_image_info():
                            why = ("failed", "A picture with no text layer")
                        tiles.append(_tile(n, f"Page {n}", [x["status"] for x in lines], why))
                        if why and not bad:
                            ask("failed", f, why[1], page=n)
                        for m in {(m["table"], m["text"]): m for m in lost}.values():
                            ask("not_found", f, f"{m['table']}: “{m['text']}” was read, but its place on the page was not found", page=n)
                        for k, v in (s["fields"].items() if s else ()):
                            if v["conf"] < LOW:
                                ask("low", f, f"{k.replace('_', ' ')} read as “{v['value']}”", page=n, conf=v["conf"], boxes=v["ev"]["boxes"])
            elif path.suffix.lower() == ".xlsx":
                wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
                for ws in wb.worksheets:
                    st = {}
                    for ri, row in enumerate(ws.iter_rows(values_only=True), 1):
                        if any(c is not None and str(c).strip() for c in row):
                            st[ri] = "read"
                    for m in by[(f["file"], ws.title)]:
                        for ri in m["rows"]:
                            if ri in st and RANK[m["status"]] > RANK[st[ri]]:
                                st[ri] = m["status"]
                    tiles.append(_tile(ws.title, ws.title, list(st.values()), bad))
                wb.close()
                if role == "cost_estimate" and not bad:
                    errs = defaultdict(list)
                    for e in (data.get(role) or {}).get("formula_errors", []):
                        errs[e["sheet"]].append(e)
                    for sh, es in errs.items():
                        n = next((e["count"] for e in es if e.get("count")), len(es))
                        ask("broken", f, f"{n} cell{'s' if n > 1 else ''} with a broken formula ({es[0]['value']})", sheet=sh, cell=es[0]["cell"])
            else:
                used = not bad and any(t.touched for t in [tracked.get(role)] if isinstance(t, Tracked))
                tiles.append(_tile("file", "Whole file", [] if bad else ["checked" if used else "extracted"], bad))
        except Exception as e:
            tiles = tiles or [_tile("file", "Whole file", [], bad or ("failed", f"{type(e).__name__}: {e}"))]
            if not bad:
                ask("failed", f, f"{type(e).__name__}: {e}")
        docs.append({"file": f["file"], "role": role, "role_label": f["role_label"], "ext": f["ext"], "tiles": tiles,
                     "lines": sum(t["units"] for t in tiles), **{k: sum(t[k] for t in tiles) for k in RANK}})
    keep = [{k: m.get(k) for k in ("file", "page", "boxes", "search", "status", "text", "table", "obs")} for m in marks if m["page"] and (m["boxes"] or m["search"])]
    return {"docs": docs, "queue": queue, "marks": keep}


def page_view(review: dict, path: Path, file: str, page: int) -> dict:
    marks = [m for m in review["coverage"]["marks"] if m["file"] == file and m["page"] == page]
    with pymupdf.open(path) as doc:
        if not 1 <= page <= doc.page_count:
            raise IndexError(page)
        pg = doc[page - 1]
        lines, _ = page_lines(pg, marks)
        return {"file": file, "page": page, "pages": doc.page_count, "width": pg.rect.width, "height": pg.rect.height, "lines": lines}
