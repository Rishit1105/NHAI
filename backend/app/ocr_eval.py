"""How well the drawing OCR reads a scanned sheet, measured against the text that was on the sheet before it was scanned.

Each synthetic DPR turns one clean GAD sheet into a picture, as a scanned sheet arrives (dprdraw._scan). The generator is
re-run here with that step watched: the sheet's text lines are taken from its vector layer just before it becomes a picture,
then the picture is read by Tesseract. Two conditions:
  clean     the picture as the generator makes it (200 dpi, grey JPEG)
  degraded  the same picture tilted 1.5 degrees, at 120 dpi, with speckle noise: closer to a photocopied sheet
Lines are paired by best match (order-free), since a drawing has no single reading order. Character error rate is edit
distance over the true characters; an unread line counts as all its characters missed. Synthetic sheets from one generator:
not a measure on real consultants' scans.
"""
from __future__ import annotations

import json
import random
import re
import tempfile
from pathlib import Path

import numpy as np
import pymupdf
from rapidfuzz.distance import Levenshtein
from scipy.optimize import linear_sum_assignment

from . import dprdraw, dprgen
from .drawings import ocr
from .drawings.reader import _lines

CACHE = Path(__file__).resolve().parents[1] / "data" / "cache" / "ocr_eval.json"
NUM = re.compile(r"\d+(?:[.+]\d+)+|\d{2,}")


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _degrade(page) -> pymupdf.Document:
    """the scanned picture made worse: tilted, coarser, speckled"""
    from PIL import Image
    pix = page.get_pixmap(dpi=120, colorspace=pymupdf.csGRAY)
    im = Image.frombytes("L", (pix.width, pix.height), pix.samples).rotate(1.5, expand=False, fillcolor=255)
    a = np.asarray(im).astype(np.int16)
    rng = np.random.default_rng(7)
    a = np.where(rng.random(a.shape) < 0.004, 0, a)                 # pepper
    a = np.clip(a + rng.normal(0, 12, a.shape), 0, 255).astype(np.uint8)
    buf = __import__("io").BytesIO()
    Image.fromarray(a).save(buf, "JPEG", quality=55)
    d = pymupdf.open()
    d.new_page(width=page.rect.width, height=page.rect.height).insert_image(page.rect, stream=buf.getvalue())
    return d


def _score(gold: list[str], got: list[str]) -> dict:
    gold, got = [_norm(g) for g in gold if _norm(g)], [_norm(g) for g in got if _norm(g)]
    chars = sum(len(g) for g in gold)
    words = sum(len(g.split()) for g in gold)
    if not got:
        return {"chars": chars, "char_errors": chars, "words": words, "word_errors": words, "lines": len(gold), "lines_exact": 0, "numbers": 0, "numbers_read": 0}
    cost = np.array([[Levenshtein.distance(g, o) for o in got] for g in gold], dtype=float)
    rows, cols = linear_sum_assignment(cost)
    ce = we = exact = 0
    paired = dict(zip(rows, cols))
    for i, g in enumerate(gold):
        if i in paired and cost[i, paired[i]] < len(g):
            o = got[paired[i]]
            ce += int(cost[i, paired[i]])
            we += Levenshtein.distance(g.split(), o.split())
            exact += g == o
        else:
            ce += len(g)
            we += len(g.split())
    nums = [n for g in gold for n in NUM.findall(g)]
    seen = {n for o in got for n in NUM.findall(o)}
    return {"chars": chars, "char_errors": ce, "words": words, "word_errors": we, "lines": len(gold), "lines_exact": exact,
            "numbers": len(nums), "numbers_read": sum(n in seen for n in nums)}


def sheets(cid: str) -> list[dict]:
    """the scanned sheet(s) of one synthetic DPR: their true lines and what OCR read, clean and degraded"""
    out = []
    orig = dprdraw._scan

    def watch(doc, i):
        gold = [ln["text"] for ln in _lines(doc[i])]
        orig(doc, i)
        clean = [ln["text"] for ln in ocr.ocr_lines(doc[i])]
        d = _degrade(doc[i])
        worse = [ln["text"] for ln in ocr.ocr_lines(d[0])]
        out.append({"cid": cid, "gold": gold, "clean": clean, "degraded": worse})
    dprdraw._scan = watch
    try:
        with tempfile.TemporaryDirectory() as t:
            dprdraw.write_drawings(dprgen.Design(cid), Path(t), dprgen.STAMP)
    finally:
        dprdraw._scan = orig
    return out


def evaluate(cids: list[str]) -> dict:
    if not ocr.available():
        return {"available": False, "note": ocr.HELP}
    per, tot = [], {"clean": {}, "degraded": {}}
    for cid in cids:
        for s in sheets(cid):
            row = {"cid": cid}
            for cond in ("clean", "degraded"):
                sc = _score(s["gold"], s[cond])
                row[cond] = sc
                for k, v in sc.items():
                    tot[cond][k] = tot[cond].get(k, 0) + v
            per.append(row)
    summ = {c: {"cer": round(t["char_errors"] / t["chars"], 4), "wer": round(t["word_errors"] / t["words"], 4),
                "lines_exact": round(t["lines_exact"] / t["lines"], 4), "numbers_read": round(t["numbers_read"] / max(1, t["numbers"]), 4),
                **{k: t[k] for k in ("chars", "words", "lines", "numbers")}} for c, t in tot.items() if t}
    return {"available": True, "engine": "Tesseract " + _version(), "sheets": len(per), "corridors": cids, "conditions": summ, "per_sheet": per,
            "note": "One scanned GAD sheet per synthetic DPR, against the text it carried before scanning. Synthetic sheets from one generator, "
                    "so this is not a measure on real consultants' scans."}


def _version() -> str:
    import subprocess
    try:
        return subprocess.run(["tesseract", "--version"], capture_output=True, text=True).stdout.split()[1]
    except Exception:
        return "?"


def cached(cids: list[str]) -> dict:
    if CACHE.exists():
        r = json.loads(CACHE.read_text())
        if r.get("corridors") == cids:
            return r
    r = evaluate(cids)
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(r))
    return r
