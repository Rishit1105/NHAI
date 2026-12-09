"""How well are tables read? Cell accuracy against tables whose contents are known exactly: the synthetic DPR generator
keeps the rows it printed, so they are rebuilt here from its design and compared with what each reader gets from the PDF.

Readers compared
  pramaan   PRAMAAN's own reader (lines grouped into rows by position, cells by x), used by Ask the DPR
  pymupdf   PyMuPDF's table finder, text strategy (the same idea as Camelot or pdfplumber on tables without ruling lines)

Score: each gold row is matched to the extracted row that shares the most cells in the same column; cell accuracy is
the share of gold cells found, in the right row and column, with the same text after whitespace is normalised.
These are synthetic tables with no ruling lines; a scanned or ruled real DPR table will score differently.
"""
from __future__ import annotations

import re
from pathlib import Path


def _c(x) -> str:
    return re.sub(r"\s+", " ", str(x if x is not None else "")).strip()


def gold(cid: str) -> list[dict]:
    from . import dprgen
    d = dprgen.Design(cid)
    folder = dprgen.folder_of(cid)
    tag = d.short
    tcs = lambda rows: [[str(k), dprgen.ch(t["from"]), dprgen.ch(t["to"]), str(int(t.get("stated", t["length"]))), t["tcs"], t["desc"][:48]] for k, t in enumerate(rows, 1)]  # noqa: E731

    def side(rows):
        out = []
        for k, x in enumerate(rows, 1):
            t = (x["lhs"] or 0) + (x["rhs"] or 0)
            out.append([str(k), dprgen.ch(x["from"]), dprgen.ch(x["to"]), "-" if x["lhs"] is None else f"{x['lhs']:.0f}", "-" if x["rhs"] is None else f"{x['rhs']:.0f}",
                        f"{x['width']:.2f}" if x["width"] < 100 else f"{x['width']:.0f}", f"{t:.0f}", x.get("tcs") or x.get("remark", "")])
        return out
    tables = [{"name": "TCS schedule", "file": folder / f"TCS Schedule ({tag}) SYNTHETIC.pdf", "rows": tcs(d.tcs_sched)},
            {"name": "Schedule B: TCS table", "file": folder / f"Schedule B ({tag}) SYNTHETIC.pdf", "rows": tcs(d.tcs)},
            {"name": "Schedule B: service roads", "file": folder / f"Schedule B ({tag}) SYNTHETIC.pdf", "rows": side(d.service)}]
    for t in tables:
        t["rows"] = [[_c(c) for c in r] for r in t["rows"]]
    return tables


def read_pramaan(path: Path) -> list[list[str]]:
    from .ask import _pdf
    return [[_c(c) for c in r["cells"]] for r in _pdf(path, "") if len(r["cells"]) > 1]


def read_pymupdf(path: Path) -> list[list[str]]:
    import pymupdf
    rows = []
    with pymupdf.open(path) as doc:
        for page in doc:
            for t in page.find_tables(strategy="text").tables:
                rows += [[_c(c) for c in r] for r in t.extract()]
    return rows


def score(gold_rows: list[list[str]], got: list[list[str]]) -> dict:
    hit = total = rows_exact = 0
    for g in gold_rows:
        best = max((sum(1 for i, c in enumerate(g) if i < len(r) and r[i] == c) for r in got), default=0)
        hit += best
        total += len(g)
        rows_exact += best == len(g)
    return {"cells": total, "correct": hit, "accuracy": round(hit / total, 4) if total else None, "rows": len(gold_rows), "rows_exact": rows_exact}


def evaluate(cids: list[str]) -> dict:
    readers = {"pramaan": read_pramaan, "pymupdf": read_pymupdf}
    cache: dict[tuple, list] = {}
    out = {k: {"cells": 0, "correct": 0, "rows": 0, "rows_exact": 0, "tables": []} for k in readers}
    for cid in cids:
        for t in gold(cid):
            if not t["rows"] or not t["file"].exists():
                continue
            for k, fn in readers.items():
                got = cache.setdefault((k, str(t["file"])), fn(t["file"]))
                s = score(t["rows"], got)
                o = out[k]
                for f in ("cells", "correct", "rows", "rows_exact"):
                    o[f] += s[f]
                o["tables"].append({"cid": cid, "table": t["name"], **s})
    for o in out.values():
        o["accuracy"] = round(o["correct"] / o["cells"], 4) if o["cells"] else None
    return {"readers": out, "corridors": cids, "note": "Synthetic tables without ruling lines; not a measure on real or scanned DPRs."}
