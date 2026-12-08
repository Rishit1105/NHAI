"""Checks extraction against a second reader.

Every value PRAMAAN takes from a PDF cites a page. This reads that page again with a different library (pypdf; the pipeline
uses PyMuPDF) and looks for the value there. It shows whether values are copied and cited correctly. It cannot show values
that were missed. Workbooks have no second text to compare with, and drawings, whose values are tidied as they are read,
are scored in drawings/score.py."""
from __future__ import annotations

import re
from functools import lru_cache

from pypdf import PdfReader

from .evidence import find_file


def _norm(s: str) -> str:
    return re.sub(r"[^0-9a-z.+]", "", s.lower().replace("–", "-").replace("—", "-"))


@lru_cache(maxsize=64)
def _pages(path: str) -> list[str]:
    return [_norm(p.extract_text() or "") for p in PdfReader(path).pages]


def score(reviews: dict[str, dict]) -> dict:
    out = {"values": 0, "found": 0, "altered_found": 0, "skipped": 0, "misses": []}
    for cid, review in reviews.items():
        skip = {d["file"] for d in review["coverage"]["docs"] if d["role"] in ("gad_drawings", "tcs_drawings")}
        for m in review["coverage"]["marks"]:
            if m["file"] in skip or not m.get("page") or not m.get("text") or m["status"] not in ("extracted", "checked", "finding"):
                continue
            path = find_file(m["file"], cid)
            pages = _pages(str(path)) if path else []
            text = pages[m["page"] - 1] if m["page"] <= len(pages) else ""
            for part in m["text"].split(" | "):
                key = _norm(part)
                if not key or not any(c.isdigit() for c in key):
                    continue
                if len(text) < 40:
                    out["skipped"] += 1
                    continue
                out["values"] += 1
                # the same value with one digit changed should not be there: shows how easily this test is passed by chance
                i = max(j for j, c in enumerate(key) if c.isdigit())
                out["altered_found"] += key[:i] + str((int(key[i]) + 3) % 10) + key[i + 1:] in text
                if key in text:
                    out["found"] += 1
                elif len(out["misses"]) < 20:
                    out["misses"].append({"cid": cid, "file": m["file"], "page": m["page"], "value": part})
    return out
