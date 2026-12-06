"""Generic table-row reconstruction over a provenance-preserving token stream."""
from __future__ import annotations

import re
from dataclasses import dataclass

from ..ingest.chainage import CH_RE, is_ch, parse_ch
from ..ingest.pdfdoc import PdfDoc, Token

NUM_RE = re.compile(r"^-?\d+(?:[.,]\d+)?$")


@dataclass
class Atom:
    text: str
    tok: Token


def atoms(tokens: list[Token]) -> list[Atom]:
    """Split tokens that pack several cells (e.g. '100 159+440 159+540')."""
    out: list[Atom] = []
    for t in tokens:
        if CH_RE.search(t.text) and " " in t.text:
            parts = re.findall(r"\d{1,3}\s?\+\s?\d{3}(?:\.\d+)?m?|\S+", t.text)
            out.extend(Atom(p, t) for p in parts)
        else:
            out.append(Atom(t.text, t))
    return out


def num(s) -> float | None:
    if s is None:
        return None
    s = str(s).strip().replace(",", "")
    m = re.match(r"^-?\d+(?:\.\d+)?", s)
    return float(m.group(0)) if m else None


def ev(doc: PdfDoc, table: str, row_atoms: list[Atom], label: str | None = None, value=None) -> dict:
    """Build an evidence record pointing to the page/bboxes of a reconstructed row."""
    toks = []
    seen = set()
    for a in row_atoms:
        if id(a.tok) not in seen:
            seen.add(id(a.tok))
            toks.append(a.tok)
    page = toks[0].page if toks else 0
    return {
        "doc": doc.role,
        "doc_title": doc.title,
        "file": doc.path.name,
        "page": page,
        "table": table,
        "row_text": " | ".join(a.text for a in row_atoms),
        "boxes": [[t.page, *t.bbox] for t in toks],
        "label": label,
        "value": value,
    }


def section(doc: PdfDoc, start_pat: str, end_pat: str | None, start_from: int = 0, last: bool = False) -> tuple[int, int]:
    if last:
        hits = [i for i in doc.find_all(start_pat) if i >= start_from]
        s = hits[-1] if hits else -1
    else:
        s = doc.find(start_pat, start_from)
    if s < 0:
        return -1, -1
    e = doc.find(end_pat, s + 1) if end_pat else len(doc.tokens)
    return s, (e if e > 0 else len(doc.tokens))


def serial_rows(doc: PdfDoc, s: int, e: int, need_ch: bool = True, max_serial: int = 400) -> list[list[Atom]]:
    """Group atoms into rows that start with consecutive serial numbers (1,2,3,…)
    optionally followed by a chainage. Robust to page breaks and repeated headers."""
    ats = atoms(doc.tokens[s:e])
    rows: list[list[Atom]] = []
    expect = 1
    cur: list[Atom] | None = None
    i = 0
    while i < len(ats):
        a = ats[i]
        t = a.text.rstrip(".")
        nxt = ats[i + 1].text if i + 1 < len(ats) else ""
        starts = False
        m_lead = re.match(r"^(\d+)\s+\D", a.text)
        if m_lead and is_ch(nxt) and int(m_lead.group(1)) in (expect, expect + 1):
            t = m_lead.group(1)
        if t.isdigit() and int(t) in (expect, expect + 1) and int(t) <= max_serial:
            starts = (not need_ch) or is_ch(nxt)
        if starts:
            if cur:
                rows.append(cur)
            expect = int(t) + 1
            cur = [Atom(t, a.tok)]
        elif cur is not None:
            cur.append(a)
        i += 1
    if cur:
        rows.append(cur)
    return rows


HEADER_WORDS = {"sr.", "no.", "sr", "no", "from", "to", "lhs", "rhs", "total", "(m)", "(km)", "remarks",
                "length (m)", "design chainage", "chainage (km)", "tcs no.", "description"}


def strip_headers(row: list[Atom]) -> list[Atom]:
    """Drop repeated table-header atoms that leak into a row at page breaks."""
    out = []
    for a in row:
        low = a.text.lower().strip()
        if low in HEADER_WORDS or low.startswith("design chainage") or low.startswith("chainage (km)"):
            continue
        out.append(a)
    return out


def chs(row: list[Atom]) -> list[tuple[float, Atom]]:
    return [(parse_ch(a.text), a) for a in row if is_ch(a.text)]


def nums_after(row: list[Atom], k: int) -> list[tuple[float | None, Atom]]:
    return [(num(a.text) if (NUM_RE.match(a.text.replace(",", "")) or a.text == "-") else None, a) for a in row[k:]]
