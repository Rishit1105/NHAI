"""Chapter and section of a piece of evidence.

NHAI asks that every observation name the document, chapter, page and table it rests on. The readers
record the file, page and table; this module finds the heading the evidence sits under, by reading
numbered headings ("6.4.1. Design Standards", "2.9.2 Vehicle Underpasses") and named ones ("Annexure – I",
"SCHEDULE – B") down the document, and taking the last one before the evidence.

A line counts as a heading only if it looks like one: a number of at most four levels, each 1–30, then
a title of at least two words that is not a quantity ("4 Lane", "76.83 MPa", "20 Years"). When no
heading is found the chapter stays empty; nothing is guessed.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

NUMBERED = re.compile(r"^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+([A-Z][A-Za-z0-9&,/()’'\-–: ]{3,80})$")
NAMED = re.compile(r"^(CHAPTER|Chapter|SECTION|Section|ANNEXURE|Annexure|ANNEX|Annex|APPENDIX|Appendix|SCHEDULE|Schedule)"
                   r"[\s\-–:]*([0-9IVX]{1,5}|[A-D])\b(.{0,60})$")
# first words that make a numbered line a quantity, not a heading
QUANTITY = {"lane", "lanes", "axle", "axles", "years", "year", "locations", "location", "nos", "no", "km", "m", "mm", "cm",
            "mpa", "msa", "kmph", "kn", "days", "months", "x", "nh", "sh", "ch", "lakh", "crore", "cr", "%", "trucks"}


def heading(line: str) -> tuple[str, int] | None:
    """(heading text, level) or None; level 1 is a chapter"""
    s = " ".join(line.split())
    if not 4 <= len(s) <= 90:
        return None
    m = NAMED.match(s)
    if m:
        return (s if len(s) <= 40 else f"{m.group(1)} {m.group(2)}"), 1
    m = NUMBERED.match(s)
    if not m:
        return None
    num, title = m.group(1), m.group(2).strip()
    parts = num.split(".")
    if parts[0].startswith("0") or any(int(p) > 30 or int(p) == 0 for p in parts):
        return None
    words = title.split()
    if words[0].lower().strip(".,") in QUANTITY or (len(words) < 2 and "." not in num and not title.isupper()):
        return None
    if re.search(r"\d+\.\d+\s*(mpa|msa|km|m|mm|%)", s, re.I) or title.endswith((",", " and", " of", " the")):
        return None
    return f"{num} {title}", len(parts)


@lru_cache(maxsize=64)
def _outline(path: str, mtime: float) -> tuple[tuple[int, float, str, int], ...]:
    """every heading in a PDF as (page, y, text, level)"""
    import pymupdf
    out = []
    with pymupdf.open(path) as doc:
        for pno, page in enumerate(doc, start=1):
            for block in page.get_text("dict").get("blocks", []):
                for line in block.get("lines", []):
                    text = "".join(sp.get("text", "") for sp in line.get("spans", []))
                    h = heading(text)
                    if h:
                        out.append((pno, float(line["bbox"][1]), h[0], h[1]))
    return tuple(out)


def outline(path: str | Path) -> list[tuple[int, float, str, int]]:
    p = Path(path)
    if p.suffix.lower() != ".pdf" or not p.exists():
        return []
    try:
        return list(_outline(str(p), p.stat().st_mtime))
    except Exception:
        return []


def locate(path: str | Path, page: int, y: float = 0.0) -> str | None:
    """'6 Engineering Design › 6.4.1 Design Standards': the chapter and the nearest heading above (page, y)"""
    before = [h for h in outline(path) if (h[0], h[1]) <= (page, y)]
    if not before:
        return None
    near = before[-1]
    top = next((h for h in reversed(before) if h[3] == 1), None)
    if top and top != near and not near[2].startswith(top[2].split()[0] + "."):
        top = None      # the last chapter heading is not this section's parent: show the section alone
    return f"{top[2]} › {near[2]}" if top and top != near else near[2]


def annotate(observations: list[dict], files: dict[str, str]) -> None:
    """add `chapter` to every evidence item; files maps file name → path"""
    for o in observations:
        for e in o.get("evidence") or []:
            if e.get("chapter"):
                continue
            if e.get("sheet"):
                e["chapter"] = f"Sheet '{e['sheet']}'"
                continue
            path, page = files.get(e.get("file") or ""), e.get("page")
            if not path or not page:
                continue
            y = 0.0
            for b in e.get("boxes") or []:
                if b and int(b[0]) == int(page):
                    y = float(b[2])
                    break
            if not y and (e.get("search") or e.get("row_text")):
                y = _find_y(path, int(page), e.get("search") or e["row_text"])
            ch = locate(path, int(page), y)
            if ch:
                e["chapter"] = ch


def _find_y(path: str, page: int, text: str) -> float:
    """top of the first place the quoted text sits on the page; 0 when it is not found"""
    try:
        import pymupdf
        with pymupdf.open(path) as d:
            if not 1 <= page <= d.page_count:
                return 0.0
            hits = d[page - 1].search_for(text[:60])
            return float(hits[0].y0) if hits else 0.0
    except Exception:
        return 0.0
