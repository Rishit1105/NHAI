"""What kind of DPR document a file is, read from its content rather than its name.

TF-IDF over words and word pairs from the first pages (or a workbook's sheet names and first rows), then logistic regression.
It is trained on the synthetic DPR packages on this machine and tested by holding out one corridor at a time, so a corridor's
own wording never helps grade it. Filename rules in pipeline.classify still decide first; this model is the second opinion that
names a file the rules cannot place, and flags a file whose name and content disagree.

All the training documents come from one generator, so they share layouts: high accuracy here says the method works on that
material, not that it will place every consultant's document. Real DPRs would need their own labelled examples.
"""
from __future__ import annotations

import pickle
import re
from pathlib import Path

from .config import DATA

MODEL = DATA / "models" / "doc_classifier.pkl"
SOURCES = (DATA / "synthetic_dpr", DATA / "synthetic_rev")
PAGES = 3
MIN_CONF = 0.55
_M = None


def text_of(path: Path) -> str:
    """the words a reader sees first; numbers and the corridor's own names are dropped so they cannot decide"""
    ext = path.suffix.lower()
    t = ""
    try:
        if ext == ".pdf":
            import pymupdf
            d = pymupdf.open(path)
            t = " ".join(d[i].get_text() for i in range(min(PAGES, d.page_count)))
        elif ext == ".xlsx":
            import openpyxl
            wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
            parts = list(wb.sheetnames)
            for ws in wb.worksheets[:6]:
                for r in ws.iter_rows(max_row=8, values_only=True):
                    parts += [str(c) for c in r if isinstance(c, str)]
            t = " ".join(parts)
        elif ext in (".kmz", ".kml"):
            t = "kml placemark linestring coordinates alignment"
    except Exception:
        return ""
    t = re.sub(r"\bSYNTHETIC\b", " ", t)
    t = re.sub(r"\(?\b(?:NH|NE)[- ]?[0-9A-Z]+\)?", " ", t)
    return re.sub(r"[0-9]+", " ", t).lower()


def _corpus():
    from .pipeline import NAME_RULES
    X, y, g = [], [], []
    for root in SOURCES:
        for pkg in sorted(p for p in root.glob("*") if p.is_dir()):
            for f in sorted(pkg.iterdir()):
                if f.suffix.lower() not in (".pdf", ".xlsx"):
                    continue
                role = next((r for pat, r in NAME_RULES if re.search(pat, f.name.lower())), None)
                if not role:
                    continue
                X.append(text_of(f))
                y.append(role)
                g.append(pkg.name.split("-")[0])
    return X, y, g


def _pipe():
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    return make_pipeline(TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=20000),
                         LogisticRegression(max_iter=2000, C=4.0))


def evaluate() -> dict:
    """leave one corridor out: train on the rest, classify its documents"""
    X, y, g = _corpus()
    groups = sorted(set(g))
    right, wrong = 0, []
    for k in groups:
        tr = [i for i, x in enumerate(g) if x != k]
        te = [i for i, x in enumerate(g) if x == k]
        m = _pipe().fit([X[i] for i in tr], [y[i] for i in tr])
        for i, p in zip(te, m.predict([X[i] for i in te])):
            if p == y[i]:
                right += 1
            else:
                wrong.append({"corridor": k, "true": y[i], "predicted": p})
    n = right + len(wrong)
    return {"documents": n, "corridors": len(groups), "roles": sorted(set(y)), "accuracy": round(right / n, 4) if n else None, "wrong": wrong,
            "method": "TF-IDF (words and pairs) + logistic regression; leave one corridor out"}


def train() -> dict:
    X, y, _ = _corpus()
    if len(set(y)) < 2:
        raise RuntimeError("no synthetic packages to learn from")
    m = _pipe().fit(X, y)
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    MODEL.write_bytes(pickle.dumps({"model": m, "documents": len(y)}))
    global _M
    _M = m
    return {"documents": len(y), "roles": sorted(set(y))}


def _model():
    global _M
    if _M is None:
        if MODEL.exists():
            _M = pickle.loads(MODEL.read_bytes())["model"]     # written by train() on this machine, never downloaded
        else:
            train()
    return _M


def predict(path: Path) -> dict | None:
    """{role, confidence, alternatives} from the content, or None when there is nothing to read"""
    t = text_of(path)
    if not t.strip():
        return None
    try:
        m = _model()
    except RuntimeError:
        return None
    pr = m.predict_proba([t])[0]
    order = pr.argsort()[::-1]
    cls = m.classes_
    return {"role": cls[order[0]], "confidence": round(float(pr[order[0]]), 3),
            "alternatives": [{"role": cls[i], "p": round(float(pr[i]), 3)} for i in order[1:3]], "sure": bool(pr[order[0]] >= MIN_CONF)}
