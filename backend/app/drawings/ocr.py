"""Local OCR for scanned sheets, through the Tesseract program. Nothing leaves the machine."""
from __future__ import annotations

import csv
import io
import shutil
import subprocess

DPI = 300
HELP = "Tesseract is not installed, so scanned sheets cannot be read. Run: brew install tesseract"


def available() -> bool:
    return shutil.which("tesseract") is not None


def ocr_lines(page) -> list[dict]:
    """text lines with bounding boxes in PDF points and a confidence from 0 to 1"""
    pix = page.get_pixmap(dpi=DPI, colorspace="gray")
    r = subprocess.run(["tesseract", "stdin", "stdout", "--psm", "11", "--dpi", str(DPI), "tsv"], input=pix.tobytes("png"),
                       capture_output=True, timeout=120)
    if r.returncode:
        raise RuntimeError(f"Tesseract failed: {r.stderr.decode(errors='replace')[:200]}")
    k = 72 / DPI
    groups: dict = {}
    for w in csv.DictReader(io.StringIO(r.stdout.decode("utf-8", "replace")), delimiter="\t", quoting=csv.QUOTE_NONE):
        if not (w.get("text") or "").strip() or float(w["conf"]) < 30:
            continue
        x, y, ww, hh = (int(w[c]) * k for c in ("left", "top", "width", "height"))
        groups.setdefault((w["block_num"], w["par_num"], w["line_num"]), []).append((w["text"].strip(), x, y, x + ww, y + hh, float(w["conf"]) / 100))
    out = []
    for ws in groups.values():
        out.append({"text": " ".join(w[0] for w in ws), "conf": sum(w[5] for w in ws) / len(ws),
                    "bbox": [round(v, 1) for v in (min(w[1] for w in ws), min(w[2] for w in ws), max(w[3] for w in ws), max(w[4] for w in ws))]})
    return out
