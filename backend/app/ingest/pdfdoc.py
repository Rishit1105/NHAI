"""PDF ingestion with full provenance.

Every text line is kept with its page number and bounding box so that any value the
validators rely on can be traced back to — and highlighted on — the exact page.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

import pymupdf

@dataclass
class Token:
    text: str
    page: int            # 1-based
    bbox: tuple          # (x0, y0, x1, y1) in PDF points
    idx: int = 0         # position in stream


@dataclass
class PdfDoc:
    path: Path
    role: str
    title: str
    page_count: int
    tokens: list[Token] = field(default_factory=list)
    page_text: list[str] = field(default_factory=list)
    sha1: str = ""
    ocr_pages: list[int] = field(default_factory=list)   # 1-based pages read by local OCR (no text layer)

    # ---- stream helpers -------------------------------------------------
    def texts(self) -> list[str]:
        return [t.text for t in self.tokens]

    def find(self, pattern: str, start: int = 0, flags=re.I) -> int:
        rx = re.compile(pattern, flags)
        for i in range(start, len(self.tokens)):
            if rx.search(self.tokens[i].text):
                return i
        return -1

    def find_all(self, pattern: str, flags=re.I) -> list[int]:
        rx = re.compile(pattern, flags)
        return [i for i, t in enumerate(self.tokens) if rx.search(t.text)]

    def window(self, start: int, end: int) -> list[Token]:
        return self.tokens[start:end]

    def page_of(self, i: int) -> int:
        return self.tokens[i].page if 0 <= i < len(self.tokens) else 0

    def search_text(self, pattern: str, flags=re.I):
        """Search full page texts; returns list of (page, match)."""
        rx = re.compile(pattern, flags)
        out = []
        for p, txt in enumerate(self.page_text, start=1):
            for m in rx.finditer(txt):
                out.append((p, m))
        return out


def _clean(s: str) -> str:
    s = s.replace("–", "-").replace("—", "-").replace("�", "-")
    s = s.replace("\xa0", " ")
    return re.sub(r"\s+", " ", s).strip()


def _running_lines(doc) -> set[tuple[int, str]]:
    """the project title printed at the head or foot of most pages: no part of any table, whatever the project"""
    seen: dict[str, set[int]] = {}
    for pno, page in enumerate(doc, start=1):
        h = page.rect.height
        for block in page.get_text("dict").get("blocks", []):
            for line in block.get("lines", []):
                y = (line["bbox"][1] + line["bbox"][3]) / 2
                if 0.12 * h < y < 0.88 * h:
                    continue
                txt = _clean("".join(sp.get("text", "") for sp in line.get("spans", [])))
                if len(txt) >= 25:
                    seen.setdefault(txt, set()).add(pno)
    return {(p, t) for t, pages in seen.items() if len(pages) >= max(4, doc.page_count / 2) for p in pages}


@lru_cache(maxsize=32)
def _ocr_ok() -> bool:
    from ..drawings import ocr
    return ocr.available()


def _ocr(page) -> list[tuple[str, tuple]]:
    """OCR lines of a scanned page, in reading order.

    Report pages are read as whole lines (Tesseract --psm 6), then a line is split only where the gap between two words is
    wide, so a table row becomes one piece per cell, as a text layer gives it. Drawings use their own reader (drawings/ocr.py)."""
    import csv
    import io
    import subprocess
    dpi = 300
    pix = page.get_pixmap(dpi=dpi, colorspace="gray")
    try:
        r = subprocess.run(["tesseract", "stdin", "stdout", "--psm", "6", "--dpi", str(dpi), "tsv"], input=pix.tobytes("png"),
                           capture_output=True, timeout=180)
    except Exception:
        return []
    if r.returncode:
        return []
    k = 72 / dpi
    rows: dict = {}
    for w in csv.DictReader(io.StringIO(r.stdout.decode("utf-8", "replace")), delimiter="\t", quoting=csv.QUOTE_NONE):
        t = (w.get("text") or "").strip()
        if not t or float(w["conf"]) < 10:
            continue
        x, y, ww, hh = (int(w[c]) * k for c in ("left", "top", "width", "height"))
        rows.setdefault((int(w["block_num"]), int(w["par_num"]), int(w["line_num"])), []).append((t, x, y, x + ww, y + hh))
    out = []
    for ws in rows.values():
        ws.sort(key=lambda w: w[1])
        height = sorted(w[4] - w[2] for w in ws)[len(ws) // 2] or 8
        seg = [ws[0]]
        for w in ws[1:]:
            if w[1] - seg[-1][3] > 1.6 * height:          # a wide gap: the next cell of a table
                out.append(seg)
                seg = []
            seg.append(w)
        out.append(seg)
    pieces = []
    for seg in out:
        text = _clean(" ".join(w[0] for w in seg))
        if text:
            box = tuple(round(v, 1) for v in (min(w[1] for w in seg), min(w[2] for w in seg), max(w[3] for w in seg), max(w[4] for w in seg)))
            pieces.append((text, box))
    pieces.sort(key=lambda p: (round(p[1][1] / 4), p[1][0]))
    return pieces


def load_pdf(path: str, role: str, title: str | None = None) -> PdfDoc:
    p = Path(path)
    with open(p, "rb") as f:
        if b"%PDF" not in f.read(1024):  # PyMuPDF would open an HTML error page as a document
            raise ValueError("not a PDF file")
    doc = pymupdf.open(p)
    h = hashlib.sha1(p.read_bytes()).hexdigest()
    out = PdfDoc(path=p, role=role, title=title or p.stem, page_count=doc.page_count, sha1=h)
    k = 0
    running = _running_lines(doc)
    for pno, page in enumerate(doc, start=1):
        text = page.get_text()
        if len(text.strip()) < 20 and page.get_images() and _ocr_ok():
            # a scanned page: read it on this machine with Tesseract; each line keeps its box on the page
            lines = _ocr(page)
            if lines:
                out.ocr_pages.append(pno)
                out.page_text.append("\n".join(t for t, _ in lines))
                for t, box in lines:
                    out.tokens.append(Token(t, pno, box, k))
                    k += 1
                continue
        out.page_text.append(text)
        d = page.get_text("dict")
        for block in d.get("blocks", []):
            for line in block.get("lines", []):
                txt = _clean("".join(sp.get("text", "") for sp in line.get("spans", [])))
                if not txt:
                    continue
                if (pno, txt) in running:
                    continue
                out.tokens.append(Token(txt, pno, tuple(round(v, 1) for v in line["bbox"]), k))
                k += 1
    doc.close()
    if not out.tokens:
        raise ValueError("no text could be read: no text layer, and local OCR (Tesseract) found none")
    return out
