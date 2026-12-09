"""A layout model for drawing sheets: label each line of text on a vector drawing as title, heading, dimension, level,
label, note, title block, drawing-list table or stamp.

Labels come from the synthetic drawing generator, which records what it drew where; features come only from what a
reader sees in the saved PDF (position, font, text shape, and the lines and boxes around the text). Trained with a
gradient-boosted tree model (scikit-learn) and measured on corridors held out of training. Scanned sheets have no text
layer and are left out. It is not a detector of regions in pictures (such as DocLayout-YOLO): that needs PyTorch and a
model larger than this machine has room for.
"""
from __future__ import annotations

import inspect
import pickle
import re
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

from .config import DATA

MODEL = DATA / "models" / "layout.pkl"
CLASSES = ["title", "heading", "dimension", "level", "label", "note", "title_block", "table", "stamp"]


def _label(fname: str, s: str, size: float, bold: bool, via_ctext: bool) -> str:
    if fname == "title_block":
        return "title_block"
    if fname == "dim":
        return "dimension"
    if fname == "__init__":
        return "stamp"
    if fname == "_index":
        return "title" if bold else "table"
    if bold and size >= 12:
        return "title"
    if bold:
        return "heading"
    if s.startswith("DECK LEVEL"):
        return "level"
    if via_ctext:
        return "label"
    return "note"


def gold(cid: str, folder: Path) -> list[dict]:
    """draw the corridor's sheets into `folder`, recording every text with its role"""
    import pymupdf
    from . import dprdraw, dprgen
    rec, saved, moved = [], {}, {}
    orig_text, orig_save, orig_insert = dprdraw.Sheet.text, pymupdf.Document.save, pymupdf.Document.insert_pdf

    def text(self, x, y, s, size=9, color=(0, 0, 0), bold=False):
        names = [f.function for f in inspect.stack()[1:6]]
        via = names[0] == "ctext"
        fname = next((n for n in names if n in ("title_block", "dim", "__init__", "_index", "_gad", "_tcs")), "")
        rec.append({"doc": id(self.p.parent), "page": self.p.number, "text": re.sub(r"\s+", " ", str(s)).strip(), "label": _label(fname, str(s), size, bold, via)})
        return orig_text(self, x, y, s, size, color, bold)

    def save(self, path, *a, **k):
        saved[id(self)] = Path(path)
        return orig_save(self, path, *a, **k)
    def insert(self, src, *a, **k):
        moved[id(src)] = (id(self), self.page_count)          # pages drawn in a scratch document, copied into a saved one
        return orig_insert(self, src, *a, **k)
    dprdraw.Sheet.text, pymupdf.Document.save, pymupdf.Document.insert_pdf = text, save, insert
    try:
        style = dprdraw.write_drawings(dprgen.Design(cid), folder, dprgen.STAMP)["style"]
    finally:
        dprdraw.Sheet.text, pymupdf.Document.save, pymupdf.Document.insert_pdf = orig_text, orig_save, orig_insert
    for r in rec:
        if r["doc"] in moved:
            r["doc"], off = moved[r["doc"]]
            r["page"] += off
    return [{**r, "file": saved.get(r["doc"]), "style": style} for r in rec if saved.get(r["doc"])]


def _geometry(page):
    hl, rects = [], []
    for d in page.get_drawings():
        for it in d["items"]:
            if it[0] == "l":
                a, b = it[1], it[2]
                if abs(a.y - b.y) < 0.5 and abs(a.x - b.x) > 8:
                    hl.append((min(a.x, b.x), max(a.x, b.x), a.y))
            elif it[0] == "re":
                r = it[1]
                if r.width > 4 and r.height > 4:
                    rects.append((r.x0, r.y0, r.x1, r.y1))
    return hl, rects


def features(page) -> list[tuple[str, list[float], tuple]]:
    """(text, feature vector, bbox) for every line of text on a page"""
    W, H = page.rect.width, page.rect.height
    hl, rects = _geometry(page)
    out = []
    for b in page.get_text("dict")["blocks"]:
        for ln in b.get("lines", []):
            t = re.sub(r"\s+", " ", "".join(s["text"] for s in ln["spans"])).strip()
            if not t:
                continue
            x0, y0, x1, y1 = ln["bbox"]
            sz = max(s["size"] for s in ln["spans"])
            bold = any("bold" in s["font"].lower() or s["font"].lower().endswith("bo") for s in ln["spans"])
            below = min((ly - y1 for lx0, lx1, ly in hl if lx0 <= (x0 + x1) / 2 <= lx1 and -1 <= ly - y1 <= 30), default=40)
            box = min(((rx1 - rx0) * (ry1 - ry0) for rx0, ry0, rx1, ry1 in rects if rx0 - 1 <= x0 and x1 <= rx1 + 1 and ry0 - 1 <= y0 and y1 <= ry1 + 1), default=W * H)
            n = len(t)
            out.append((t, [x0 / W, y0 / H, x1 / W, y1 / H, (x1 - x0) / W, sz, float(bold), n, sum(c.isdigit() for c in t) / n,
                            sum(c.isupper() for c in t) / n, sum(c.isalpha() for c in t) / n, float("=" in t), float(":" in t), float("+" in t),
                            float(bool(re.fullmatch(r"[\d.,]+", t))), float(bool(re.match(r"^[AP]\d+$", t))), float("RL" in t), len(t.split()),
                            below, box / (W * H), float(box >= W * H * 0.99)], (x0, y0, x1, y1)))
    return out


def dataset(cids: list[str]) -> list[dict]:
    import pymupdf
    rows = []
    for cid in cids:
        with tempfile.TemporaryDirectory() as tmp:
            g = gold(cid, Path(tmp))
            by = defaultdict(list)
            for r in g:
                by[(str(r["file"]), r["page"], r["text"])].append(r["label"])
            for f in {str(r["file"]) for r in g}:
                with pymupdf.open(f) as doc:
                    for pg in doc:
                        for t, x, _ in features(pg):
                            labs = by.get((f, pg.number, t))
                            if labs:
                                rows.append({"cid": cid, "x": x, "y": labs.pop(0), "style": g[0]["style"]})
    return rows


def _model():
    from sklearn.ensemble import HistGradientBoostingClassifier
    return HistGradientBoostingClassifier(max_iter=200, learning_rate=0.1, random_state=7)


def _report(y_true, y_pred) -> dict:
    per = {}
    for c in CLASSES:
        tp = sum(1 for a, b in zip(y_true, y_pred) if a == c and b == c)
        fp = sum(1 for a, b in zip(y_true, y_pred) if a != c and b == c)
        fn = sum(1 for a, b in zip(y_true, y_pred) if a == c and b != c)
        if tp + fn == 0:
            continue
        p = tp / (tp + fp) if tp + fp else 0.0
        r = tp / (tp + fn)
        per[c] = {"n": tp + fn, "precision": round(p, 3), "recall": round(r, 3), "f1": round(2 * p * r / (p + r), 3) if p + r else 0.0}
    acc = sum(a == b for a, b in zip(y_true, y_pred)) / len(y_true)
    return {"lines": len(y_true), "accuracy": round(acc, 4), "macro_f1": round(sum(v["f1"] for v in per.values()) / len(per), 4), "classes": per}


def train(cids: list[str], folds: int = 3) -> dict:
    """grouped cross-validation by corridor, then a final model on every corridor"""
    rows = dataset(cids)
    groups = sorted(set(r["cid"] for r in rows))
    yt, yp = [], []
    for k in range(folds):
        test = set(groups[k::folds])
        tr = [r for r in rows if r["cid"] not in test]
        te = [r for r in rows if r["cid"] in test]
        m = _model().fit(np.array([r["x"] for r in tr]), [r["y"] for r in tr])
        yt += [r["y"] for r in te]
        yp += list(m.predict(np.array([r["x"] for r in te])))
    rep = {**_report(yt, yp), "corridors": groups, "folds": folds, "labels": dict(Counter(r["y"] for r in rows)),
           "baseline_accuracy": round(Counter(yt).most_common(1)[0][1] / len(yt), 4),
           "note": "Synthetic vector drawings from one generator, grouped by corridor so no corridor is in both training and test."}
    styles = sorted({r["style"] for r in rows})
    if len(styles) == 2:                       # harder: train on one title-block layout, test on the other
        a, b = ([r for r in rows if r["style"] == s] for s in styles)
        cross = []
        for tr, te in ((a, b), (b, a)):
            m = _model().fit(np.array([r["x"] for r in tr]), [r["y"] for r in tr])
            cross.append(_report([r["y"] for r in te], list(m.predict(np.array([r["x"] for r in te])))))
        rep["unseen_layout"] = {"accuracy": round(sum(c["accuracy"] * c["lines"] for c in cross) / sum(c["lines"] for c in cross), 4),
                                "macro_f1": round(sum(c["macro_f1"] for c in cross) / 2, 4),
                                "title_block_recall": round(sum(c["classes"].get("title_block", {}).get("recall", 0) for c in cross) / 2, 4),
                                "classes": {k: round(sum(c["classes"].get(k, {}).get("f1", 0) for c in cross) / 2, 3) for k in CLASSES}}
    m = _model().fit(np.array([r["x"] for r in rows]), [r["y"] for r in rows])
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    MODEL.write_bytes(pickle.dumps({"model": m, "report": rep}))
    return rep


def load():
    return pickle.loads(MODEL.read_bytes()) if MODEL.exists() else None


def predict(path: Path, page_no: int) -> list[dict]:
    import pymupdf
    m = load()
    if not m:
        raise FileNotFoundError("The layout model has not been trained. Run scripts/train_layout.py.")
    with pymupdf.open(path) as doc:
        if not 0 < page_no <= len(doc):
            raise ValueError("no such page")
        f = features(doc[page_no - 1])
    if not f:
        return []
    proba = m["model"].predict_proba(np.array([x for _, x, _ in f]))
    cls = list(m["model"].classes_)
    return [{"text": t, "label": cls[int(p.argmax())], "confidence": round(float(p.max()), 3), "bbox": [round(v, 1) for v in b]} for (t, _, b), p in zip(f, proba)]
