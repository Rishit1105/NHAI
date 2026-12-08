"""Evidence rendering: the exact PDF page with the extracted value highlighted, or the workbook cell window."""
from __future__ import annotations

import io
import re
from functools import lru_cache
from pathlib import Path

import openpyxl
import pymupdf
from openpyxl.utils import column_index_from_string, get_column_letter

from .config import SAMPLES


@lru_cache(maxsize=1)
def _index() -> dict:
    idx = {}
    from .config import DATA
    for root in (SAMPLES, DATA / "synthetic_dpr"):
        if not root.exists():
            continue
        for p in root.rglob("*"):
            if p.is_file() and p.suffix.lower() in (".pdf", ".xlsx"):
                idx.setdefault(p.name, p)
    return idx


def find_file(name: str, cid: str | None = None) -> Path | None:
    """The source file in the package it belongs to. Two packages may hold files of the same name, so an uploaded
    package is only ever searched by its own id."""
    from .twin.model import is_upload, package_folder
    name = Path(name).name
    if cid and (folder := package_folder(cid)) and folder.exists():
        hit = next((p for p in folder.rglob("*") if p.is_file() and p.name == name), None)
        if hit or is_upload(cid):
            return hit
    p = _index().get(name)
    if p is None:
        _index.cache_clear()
        p = _index().get(name)
    return p


def render_page(file: str, page: int, boxes: list[list[float]] | None = None, search: str | None = None,
                zoom: float = 1.8, crop: bool = False, plain: bool = False, cid: str | None = None) -> tuple[bytes, dict]:
    """plain: draw no highlight; the viewer draws its own overlay from meta["rects"]"""
    path = find_file(file, cid)
    if not path:
        raise FileNotFoundError(file)
    doc = pymupdf.open(path)
    pg = doc[max(0, min(page - 1, doc.page_count - 1))]
    rects = [pymupdf.Rect(*b[1:5]) for b in (boxes or []) if int(b[0]) == page]
    if search:
        for s in [search, search.split("\n")[0]]:
            s = re.sub(r"\s+", " ", s).strip()
            if len(s) >= 2:
                hits = pg.search_for(s)
                if hits:
                    rects.extend(hits[:3])
                    break
    for r in ([] if plain else rects):
        a = pg.add_highlight_annot(r)
        a.set_colors(stroke=(1.0, 0.72, 0.1))
        a.update(opacity=0.45)
    union = None
    for r in rects:
        union = r if union is None else union | r
    clip = None
    if crop and union is not None:
        pr = pg.rect
        clip = pymupdf.Rect(pr.x0, max(pr.y0, union.y0 - 160), pr.x1, min(pr.y1, union.y1 + 160))
    pix = pg.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip, alpha=False)
    meta = {"page": page, "pages": doc.page_count, "width": pg.rect.width, "height": pg.rect.height, "highlights": len(rects),
            "focus": [union.x0, union.y0, union.x1, union.y1] if union is not None else None,
            "rects": [[round(r.x0, 1), round(r.y0, 1), round(r.x1, 1), round(r.y1, 1)] for r in rects]}
    data = pix.tobytes("png")
    doc.close()
    return data, meta


def sheet_window(file: str, sheet: str, cell: str, rows: int = 8, cols: int = 8, full: bool = False, cid: str | None = None) -> dict:
    """a window around the cell, or with full=True the sheet's used range (capped at 600 rows x 40 columns)"""
    path = find_file(file, cid)
    if not path:
        raise FileNotFoundError(file)
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb[sheet] if sheet in wb.sheetnames else wb[next(s for s in wb.sheetnames if s.strip() == sheet.strip())]
    first = (cell or "A1").split(",")[0].strip()
    m = re.match(r"([A-Z]+)(\d+)", first)
    col = column_index_from_string(m.group(1)) if m else 1
    row = int(m.group(2)) if m else 1
    hl = [c.strip() for c in (cell or "").split(",") if re.match(r"[A-Z]+\d+", c.strip())]
    if full:
        max_r, max_c = ws.max_row or row + 40, ws.max_column or col + 10
        r0 = 1 if row < 560 else row - 300
        c0 = 1 if col < 36 else col - 20
        rows = min(max(max_r, row + 10), r0 + 599) - r0
        cols = min(max(max_c, col + 4), c0 + 39) - c0
    else:
        r0, c0 = max(1, row - rows // 2), max(1, col - 2)
    data = []
    for r in ws.iter_rows(min_row=r0, max_row=r0 + rows, min_col=c0, max_col=c0 + cols, values_only=True):
        data.append(["" if v is None else (round(v, 2) if isinstance(v, float) else str(v))[:60] if not isinstance(v, (int, float)) else (round(v, 2) if isinstance(v, float) else v) for v in r])
    data = [r + [""] * (cols + 1 - len(r)) for r in data]
    if full:  # trim empty rows and columns beyond the data and the marked cells
        keep_r = max([i for i, r in enumerate(data) if any(v != "" for v in r)] + [row - r0 + 3])
        data = data[:keep_r + 1]
        used_c = [j for j in range(cols + 1) if any(r[j] != "" for r in data)]
        keep_c = max(used_c + [col - c0 + 2])
        data = [r[:keep_c + 1] for r in data]
        cols = keep_c
    wb.close()
    return {"sheet": ws.title, "origin": [r0, c0], "cols": [get_column_letter(c0 + i) for i in range(cols + 1)], "rows": data, "highlight": hl}
