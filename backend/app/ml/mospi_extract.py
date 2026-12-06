"""Extract project rows from MoSPI IPMD Flash Reports (public PDFs).

The monthly Flash Report lists every central-sector project of Rs 150 Cr and
above with its approval date, original / revised / anticipated commissioning,
original / revised / anticipated cost, spend and physical progress. State and
sector are merged cells printed once at the start of each group, so they are
carried forward in reading order.

    python -m app.ml.mospi_extract            # reads data/mospi/*.pdf
"""
from __future__ import annotations

import csv
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2] / "data" / "mospi"
MONTHS = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}

ROW = re.compile(
    r"(?P<sl>\b\d{1,4})\s*\n(?P<name>.*?)\n\(\s*(?P<agency>[^()\n]{1,40}?)\s*\)\s*\n\(\s*(?P<code>[A-Z]?\d{6,})\s*\)\s*\n"
    r"(?P<appr>\d{1,2}[/-]\d{4}|N\.?A\.?)\s*\n(?P<orig>\d{1,2}/\d{4}|N\.?A\.?)\s*\n\((?P<rev>[^)\n]*)\)\s*\n\{(?P<ant>[^}\n]*)\}\s*\n"
    r"(?P<c0>[\d,]+\.?\d*)\s*\n\((?P<c1>[^)\n]*)\)\s*\n\{(?P<c2>[^}\n]*)\}\s*\n(?P<exp>[\d,]+\.?\d*|N\.?A\.?)\s*\n(?P<prog>[\d.]+|N\.?A\.?)",
    re.S)
# PAIMANA web-generated layout (2026): state inline, no anticipated column
ROW2 = re.compile(
    r"(?P<sl>\b\d{1,4})\s*\n(?P<name>.*?)\n\(\s*(?P<agency>[^()\n]{1,40}?)\s*\)\s*\n\(\s*(?P<code>\d{5,})\s*\)\s*\n\([^)\n]*\)\s*\([^)\n]*\)\s*\n"
    r"(?P<state>[A-Za-z &]+?)\s*\n(?P<appr>\d{1,2}/\d{4})\s*\n\((?P<start>[^)\n]*)\)\s*\n(?P<orig>\d{1,2}/\d{4})\s*\n\((?P<rev>[^)\n]*)\)\s*\n"
    r"(?P<c0>[\d,]+\.?\d*)\s*\n\((?P<c1>[^)\n]*)\)\s*\n(?P<exp>[\d,]+\.?\d*)\s*\n(?P<prog>[\d.]+)",
    re.S)
NOT_LABEL = re.compile(r"^(State|Sector|MOSPI|Sl No|Table)", re.I)


def month(s: str) -> float | None:
    """'4/2024', 'May-24' or 'N.A.' -> months since year 0."""
    s = (s or "").strip()
    m = re.fullmatch(r"(\d{1,2})[/-](\d{4})", s)
    if m:
        return int(m.group(2)) * 12 + int(m.group(1)) - 1
    m = re.fullmatch(r"([A-Za-z]{3})[- ](\d{2,4})", s)
    if m and m.group(1).lower() in MONTHS:  # May-24 / Jul-2025
        y = int(m.group(2))
        return (y + 2000 if y < 100 else y) * 12 + MONTHS[m.group(1).lower()] - 1
    return None


def money(s: str) -> float | None:
    s = (s or "").replace(",", "").strip()
    try:
        return float(s)
    except ValueError:
        return None


def report_month(doc) -> float | None:
    for p in doc.pages(0, min(8, doc.page_count)):
        m = re.search(r"MOSPI_\s*\(\s*([A-Za-z]+)\s+(\d{4})\s*\)", p.get_text())
        if m and m.group(1)[:3].lower() in MONTHS:
            return int(m.group(2)) * 12 + MONTHS[m.group(1)[:3].lower()] - 1
        # PAIMANA cover page: a line that is just "JULY 2026"
        m = re.search(r"(?m)^\s*([A-Za-z]{3,9})\s+(20\d\d)\s*$", p.get_text())
        if m and m.group(1)[:3].lower() in MONTHS:
            return int(m.group(2)) * 12 + MONTHS[m.group(1)[:3].lower()] - 1
    return None


def labels(page):
    """State (x<60) and sector (85<=x<110) labels with their y, merged across wrapped lines."""
    out, last = [], None
    lines = []
    for b in page.get_text("dict")["blocks"]:
        for l in b.get("lines", []):
            t = "".join(s["text"] for s in l["spans"]).strip()
            x, y = l["bbox"][0], l["bbox"][1]
            if t and not NOT_LABEL.match(t) and t.upper() == t and re.search(r"[A-Z]{2}", t):
                kind = "state" if x < 60 else "sector" if 85 <= x < 110 else None
                if kind:
                    lines.append((kind, y, t))
    lines.sort(key=lambda r: (r[0], r[1]))
    for kind, y, t in lines:
        if last and last[0] == kind and y - last[3] < 16:
            last[2] += ("" if last[2].endswith(("TR", "A")) and len(t) <= 2 else " ") + t
            last[3] = y
        else:
            last = [kind, y, t, y]
            out.append(last)
    return [(k, y, re.sub(r"\s+", " ", t)) for k, y, t, _ in out]


def extract(pdf: Path):
    doc = pymupdf.open(pdf)
    rep = report_month(doc)
    state = sector = None
    rows = []
    for page in doc:
        text = page.get_text()
        if not re.search(r"\(\s*[A-Z]?\d{5,}\s*\)", text):
            continue
        labs = sorted(labels(page), key=lambda r: r[1])
        code_y = {}
        for b in page.get_text("dict")["blocks"]:
            for l in b.get("lines", []):
                t = "".join(s["text"] for s in l["spans"])
                m = re.search(r"\(\s*([A-Z]?\d{6,})\s*\)", t)
                if m:
                    code_y[m.group(1)] = l["bbox"][1]
        li = 0
        for m in ROW.finditer(text):
            y = code_y.get(m["code"], 0)
            while li < len(labs) and labs[li][1] <= y:
                if labs[li][0] == "state":
                    state = labs[li][2]
                else:
                    sector = labs[li][2]
                li += 1
            rows.append(_row(rep, pdf, state, sector, m))
        for m in ROW2.finditer(text):
            r = _row(rep, pdf, m["state"].strip().upper(), None, m)
            r["ant_end"] = r["rev_end"] or r["orig_end"]
            r["cost_ant"] = r["cost_rev"] or r["cost0"]
            rows.append(r)
    return rows


def _name(raw: str) -> str:
    # an unparsed row before this one is swallowed by the lazy name group: keep the text after its last serial
    raw = re.split(r"\n\s*\d{1,4}\s*\n", "\n" + raw + "\n")[-1]
    # a swallowed row can also leave its agency, code and figures: keep the text after the last figure
    raw = re.split(r"\n(?:[\d,.]+|N\.?A\.?|\{[^}\n]*\}|\([^)\n]*\))\s*(?=\n)", "\n" + raw)[-1]
    return re.sub(r"\s+", " ", raw).strip()


def _row(rep, pdf, state, sector, m):
    g = m.groupdict()
    return {
                "report": rep, "file": pdf.name, "state": state, "sector": sector,
                "name": _name(m["name"]), "agency": m["agency"].strip(), "code": m["code"],
                "approved": month(m["appr"]), "orig_end": month(m["orig"]), "rev_end": month(m["rev"]),
                "ant_end": month(g.get("ant")), "cost0": money(m["c0"]), "cost_rev": money(m["c1"]),
                "cost_ant": money(g.get("c2")), "spent": money(m["exp"]), "progress": money(m["prog"]),
            }


def main(argv=None):
    files = sorted(ROOT.glob("*.pdf"))
    allrows = []
    for f in files:
        r = extract(f)
        print(f"{f.name}: {len(r)} projects", file=sys.stderr)
        allrows += r
    # latest report wins for each project code
    latest = {}
    for r in sorted(allrows, key=lambda r: r["report"] or 0):
        # PAIMANA re-coded projects in 2026, so the name is the stable key across formats
        latest[re.sub(r"[^A-Z0-9]", "", r["name"].upper())[:60]] = r
    out = ROOT / "projects.csv"
    with out.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(allrows[0]))
        w.writeheader()
        w.writerows(latest.values())
    print(f"{len(latest)} unique projects -> {out}", file=sys.stderr)
    # every sighting, one row per project per report: the panel the survival labels are built from
    for r in allrows:
        r["key"] = re.sub(r"[^A-Z0-9]", "", r["name"].upper())[:60]
    with (ROOT / "sightings.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(allrows[0]))
        w.writeheader()
        w.writerows(allrows)
    print(f"{len(allrows)} sightings -> {ROOT / 'sightings.csv'}", file=sys.stderr)


if __name__ == "__main__":
    main()
