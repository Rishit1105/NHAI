"""Ask the DPR: find the lines that answer a question, and show them on their page.

No language model writes the answer. Every reply is a line of the DPR with its page or cell, so it cannot say something the
DPR does not. A question whose words are not in the DPR gets no answer, and the reply says which words were missing.
"""
from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

import openpyxl
import pymupdf

from .evidence import find_file
from .ingest.chainage import fmt_ch

STOP = set("""a about all along an and any are as at be been by can could detail details did do does dpr each find for from get give given had has have here how i in
is it its list located location many me much must need of on one or our please propose proposed provide provided report road's shall should show state stated tell than that the
their them there these they this to up use used value was we were what whats when where which who whose why will with would you your chainage ch km layer
kya hai hain kitna kitne kitni kahan ka ki ke ko mein me se batao bataiye kaun""".split())
# a question's everyday words, and the words a DPR uses for them
SAME = {"underpass": ["vup", "lvup", "pup", "svup"], "subway": ["pup", "underpass"], "vehicular": ["vup"], "pedestrian": ["pup"], "vup": ["vehicular"], "pup": ["pedestrian"],
        "bitumen": ["bituminous", "dbm"], "asphalt": ["bituminous", "dbm", "bc"], "thickness": ["mm"], "thick": ["mm"], "crust": ["pavement"], "width": ["wide", "metre"], "wide": ["width"],
        "bend": ["curve"], "curve": ["bend"], "slope": ["gradient", "grade"], "budget": ["cost"], "price": ["rate", "cost"], "expense": ["cost"], "kmph": ["speed"], "kmh": ["speed"],
        "row": ["right", "way"], "aadt": ["pcu"], "traffic": ["pcu", "msa"], "soil": ["cbr", "subgrade"], "subgrade": ["sub"], "long": ["length"], "length": ["extent"],
        "concrete": ["pqc", "dlc"], "drawing": ["gad"], "crossing": ["junction"], "intersection": ["junction"], "shoulder": ["paved"], "toll": ["plaza"], "contractor": ["consultant"], "flyover": ["fo"],
        "land": ["acquisition"], "lane": ["lane"], "guardrail": ["barrier"], "streetlight": ["lighting"], "tree": ["plantation", "felling"]}
SOFT = {"total", "project", "number", "count", "overall"}     # these rank the lines that match but do not choose them
COUNT = re.compile(r"\bhow many\b|\bnumber of\b|\bcount of\b|\bkitn[aei]\b", re.I)
ENOUGH = 0.62      # share of the question's weight that a line must carry to count as an answer
CH = re.compile(r"\b(\d{1,3})\s*\+\s*(\d{3})\b")


def stem(w: str) -> str:
    if len(w) > 4 and w.endswith("ies"):
        return w[:-3] + "y"
    if len(w) > 4 and w.endswith(("sses", "xes", "ches", "shes")):
        return w[:-2]
    return w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith(("ss", "us", "is")) else w


def words(s: str) -> list[str]:
    return [stem(w) for w in re.findall(r"[a-z]+|\d+(?:\.\d+)?", s.lower().replace(",", "").replace("'s", ""))]


STOP_STEMS = {stem(w) for w in STOP}      # 'does' becomes 'doe' once stemmed


def chainages(s: str) -> list[float]:
    return [int(a) * 1000 + int(b) for a, b in CH.findall(s)]


# ---------------------------------------------------------------- reading the DPR into lines
def _furniture(t: str, box, h: float) -> bool:
    """watermarks, running heads and feet"""
    return not t or t == "SYNTHETIC" or t.startswith("SYNTHETIC DPR") or box[3] - box[1] > 50 or box[1] > 0.95 * h


def _is_value(c: str) -> bool:
    return bool(re.match(r"^(rs\.?\s*)?[\d,.+\-/ ]+(\s?(m|mm|km|kmph|msa|%|cr|nos?|sqm|cum))?\.?$", c.strip(), re.I)) or c.strip().lower() in ("nil", "-")


def _pdf(path: Path, role: str) -> list[dict]:
    out, head, header = [], "", []
    doc = pymupdf.open(path)
    for pno, page in enumerate(doc, 1):
        lines = []
        for b in page.get_text("dict")["blocks"]:
            for ln in b.get("lines", []):
                t = re.sub(r"\s+", " ", "".join(s["text"] for s in ln["spans"])).strip()
                if not _furniture(t, ln["bbox"], page.rect.height):
                    lines.append((t, ln["bbox"], any("bold" in s["font"].lower() for s in ln["spans"]), ln["spans"][0]["size"]))
        lines.sort(key=lambda x: ((x[1][1] + x[1][3]) / 2, x[1][0]))
        rows: list[list] = []
        for x in lines:
            mid = (x[1][1] + x[1][3]) / 2
            if rows and rows[-1][0][1][1] < mid < rows[-1][0][1][3] and abs(rows[-1][0][1][1] - x[1][1]) < 5:
                rows[-1].append(x)
            else:
                rows.append([x])
        para = []       # a table that runs over the page keeps its heading

        def flush():
            if para:
                out.append({"page": pno, "head": head, "cells": [" ".join(x[0] for x in para)], "header": [], "boxes": [[pno, *x[1]] for x in para]})
                para.clear()

        for r in rows:
            r.sort(key=lambda x: x[1][0])
            if len(r) == 1:
                t, box, bold, size = r[0]
                if bold or re.match(r"^\d+(\.\d+)*\.?\s+[A-Z][^.]{2,60}$", t):
                    flush()
                    head, header = t, []
                    continue
                header = header if header and not t.endswith(".") else []
                if para and (box[1] - para[-1][1][3] > 4 or para[-1][0].endswith(".") and re.match(r"^(\(\w+\)|\d+\.)", t)):
                    flush()
                para.append(r[0])
                if len(para) >= 6 and t.endswith("."):
                    flush()
            else:
                flush()
                cells = [x[0] for x in r]
                if not any(_is_value(c) for c in cells) and (all(x[2] for x in r) or not header):
                    if all(x[2] for x in r):
                        header = cells
                        continue
                out.append({"page": pno, "head": head, "cells": cells, "header": header if len(header) == len(cells) else [], "boxes": [[pno, *x[1]] for x in r]})
        flush()
    doc.close()
    return out


def _num(v) -> str:
    """digits grouped the Indian way"""
    whole, _, dec = f"{abs(v):.2f}".rstrip("0").rstrip(".").partition(".")
    if len(whole) > 3:
        whole = re.sub(r"(?<=\d)(?=(\d\d)+$)", ",", whole[:-3]) + "," + whole[-3:]
    return ("-" if v < 0 else "") + whole + (f".{dec}" if dec else "")


def _xlsx(path: Path) -> list[dict]:
    out = []
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    for ws in wb.worksheets:
        header: list[str] = []
        for n, row in enumerate(ws.iter_rows(values_only=True), 1):
            vals = [(i, v) for i, v in enumerate(row) if v not in (None, "")]
            if not vals:
                continue
            text = [_num(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else str(v) for _, v in vals]
            if len(vals) >= 3 and all(isinstance(v, str) and not CH.search(v) for _, v in vals) and not any(ch.isdigit() and _is_value(c) for c in text for ch in c[:1]):
                header = [str(v) if v is not None else "" for v in row]
                continue
            hd = [header[i] if i < len(header) else "" for i, _ in vals]
            out.append({"sheet": ws.title, "cell": ",".join(f"{openpyxl.utils.get_column_letter(i + 1)}{n}" for i, _ in vals), "head": ws.title, "cells": text, "header": hd if any(hd) else [], "boxes": []})
    wb.close()
    return out


SHOW = ("drawing_no", "title", "chainage", "spans", "overall", "deck_width", "skew", "foundation", "consultant", "date", "tcs", "paved_width", "median")


def _drawings(d: dict) -> list[dict]:
    out = []
    for s in d.get("sheets") or []:
        f = {k: (v.get("value") if isinstance(v, dict) else v) for k, v in (s.get("fields") or {}).items()}
        f = {k: ", ".join(f"{a} x {b:g} m" for a, b in v) if k == "spans" and isinstance(v, list) else v for k, v in f.items() if k in SHOW and v not in (None, "", [])}
        if f:
            names = list(f)
            out.append({"page": s["page"], "head": s.get("kind_label") or "Drawing", "cells": [str(f[k]) for k in names], "header": [k.replace("_", " ").capitalize() for k in names],
                        "boxes": [], "ev": s.get("ev")})
    return out


class Index:
    def __init__(self, review: dict, cid: str):
        self.rows: list[dict] = []
        seen = set()
        for d in review["package"]["documents"]:
            role, path = d["role"], find_file(d["file"], cid)
            if not path:
                continue
            try:
                got = _drawings(review["extracted"].get(role) or {}) if role in ("gad_drawings", "tcs_drawings") else _pdf(path, role) if d["ext"] == "pdf" else _xlsx(path) if d["ext"] == "xlsx" else []
            except Exception:
                continue        # an unreadable file is already reported by the review
            if role in ("gad_drawings", "tcs_drawings"):
                got = [g for g in got if (g.get("ev") or {}).get("file") in (None, d["file"])]
            for g in got:
                key = (d["file"], g.get("page"), g.get("sheet"), g["head"], tuple(g["cells"]))
                if key in seen or sum(len(c) for c in g["cells"]) < 4:
                    continue
                seen.add(key)
                body = " ".join(g["cells"])
                g.update(file=d["file"], doc=role, doc_title=Path(d["file"]).stem, body=words(body), context=set(words(g["head"] + " " + " ".join(g["header"]) + " " + d.get("role_label", ""))),
                         ch=chainages(body))
                self.rows.append(g)
        df = Counter(w for r in self.rows for w in set(r["body"]) | r["context"])
        n = len(self.rows) or 1
        self.idf = {w: math.log(1 + (n - c + 0.5) / (c + 0.5)) for w, c in df.items()}
        self.rare = math.log(1 + (n + 0.5) / 0.5)
        self.avg = sum(len(r["body"]) for r in self.rows) / n
        self.by = defaultdict(set)
        for i, r in enumerate(self.rows):
            for w in set(r["body"]) | r["context"]:
                self.by[w].add(i)

    def known(self, w: str) -> bool:
        return w in self.idf or any(stem(x) in self.idf for x in SAME.get(w, []))

    def search(self, q: str, top: int = 6) -> dict:
        q = re.sub(r"\b(light )?(vehicular|pedestrian) (under ?pass(es)?|subways?)", lambda m: "lvup" if m[1] else m[2][0] + "up", q, flags=re.I)
        at, count = chainages(q), bool(COUNT.search(q))
        terms = list(dict.fromkeys(w for w in words(CH.sub(" ", q)) if w not in STOP and w not in STOP_STEMS and (len(w) > 1 or w.isdigit())))
        soft = [w for w in terms if w in SOFT]
        terms = [w for w in terms if w not in SOFT] or soft
        if not terms and not at:
            return {"answers": [], "missing": [], "asked": []}
        missing = [w for w in terms if not self.known(w)]
        # a word the DPR never uses weighs the most, so it cannot be passed over in silence
        weight = {w: max([self.idf.get(w, 0)] + [0.8 * self.idf.get(stem(x), 0) for x in SAME.get(w, [])]) or self.rare for w in terms}
        whole = sum(weight.values()) + (3.0 if at else 0)
        cand = set().union(*(self.by.get(x, set()) for w in terms for x in [w, *map(stem, SAME.get(w, []))])) if terms else set()
        if at:
            cand |= {i for i, r in enumerate(self.rows) if r["ch"]}
        hits = []
        for i in cand:
            r = self.rows[i]
            tf, score, carried = Counter(r["body"]), 0.0, 0.0
            for w in terms:
                alt = [(w, 1.0)] + [(stem(x), 0.8) for x in SAME.get(w, [])]
                inb = max((m * tf[x] * 2.2 / (tf[x] + 1.2 * (0.25 + 0.75 * len(r["body"]) / self.avg)) for x, m in alt if tf[x]), default=0)
                inc = max((m for x, m in alt if x in r["context"]), default=0)
                score += weight[w] * (inb + 0.45 * inc)
                carried += weight[w] * (1 if inb else 0.85 if inc else 0)
            if at:
                near = self._near(r["ch"], at)
                wide = len(r["ch"]) >= 2 and r["ch"][1] - r["ch"][0] > 5000
                score += (3 if wide else 5) * near
                carried += 3.0 * near
            if carried / whole >= ENOUGH:
                # a line that states a figure or a name beats a bare heading
                score += sum(1.5 * self.idf.get(w, 0) for w in soft if w in tf)
                if count and any(re.fullmatch(r"\d{1,4}", c) for c in r["cells"][-1:]) and len(r["cells"]) <= 3 and not any(re.fullmatch(r"\d+\.\d+", c) for c in r["cells"]):
                    score *= 2
                score *= (carried / whole) ** 2 * (1.0 + 0.15 * any(_is_value(c) for c in r["cells"]) + 0.15 * (r["doc"] == "dpr_main"))
                hits.append((score, carried / whole, i))
        hits.sort(reverse=True)
        best = hits[0][0] if hits else 0
        out = []
        for s, c, i in [h for h in hits if h[0] >= 0.35 * best][:top]:
            r = self.rows[i]
            row = " | ".join(r["cells"])
            ev = r.get("ev") or {"doc": r["doc"], "doc_title": r["doc_title"], "file": r["file"], "page": r.get("page"), "sheet": r.get("sheet"), "cell": r.get("cell"), "table": r["head"], "row_text": row[:160], "boxes": r["boxes"]}
            out.append({"head": r["head"], "cells": r["cells"], "header": r["header"], "doc_title": r["doc_title"], "page": r.get("page"), "sheet": r.get("sheet"), "cell": r.get("cell"), "match": round(c, 2), "evidence": ev})
        return {"answers": out, "found": len(hits), "missing": missing, "asked": terms + [fmt_ch(x) for x in at]}

    @staticmethod
    def _near(have: list[float], at: list[float]) -> float:
        if not have:
            return 0
        x = at[0]
        if len(have) >= 2 and have[0] <= x <= have[1]:
            return 1
        d = min(abs(h - x) for h in have)
        return 1 if d <= 10 else 0.9 if len(have) == 1 and d <= 250 else 0


@lru_cache(maxsize=6)
def _index(cid: str, stamp: float) -> Index:
    from .twin.model import _review_cache
    return Index(_review_cache(cid), cid)


def rows(cid: str, review: dict) -> list[dict]:
    """every line PRAMAAN read from the DPR's documents, as the question index holds them"""
    files = [p for d in review["package"]["documents"] if (p := find_file(d["file"], cid))]
    return _index(cid, max((p.stat().st_mtime for p in files), default=0)).rows


def ask(cid: str, q: str, review: dict) -> dict:
    files = [p for d in review["package"]["documents"] if (p := find_file(d["file"], cid))]
    ix = _index(cid, max((p.stat().st_mtime for p in files), default=0))
    r = ix.search(q)
    for a in r["answers"]:
        a["findings"] = [{"id": o["id"], "title": o["title"], "severity": o["severity"]} for o in review["observations"] if any(_same_row(e, a) for e in o["evidence"])][:3]
    return {**r, "q": q, "lines": len(ix.rows), "documents": len(files)}


def _same_row(e: dict, a: dict) -> bool:
    v = a["evidence"]
    if e.get("file") != v["file"]:
        return False
    if v.get("sheet"):
        digits = lambda c: "".join(x for x in (c or "").split(",")[0] if x.isdigit())     # noqa: E731
        return e.get("sheet") == v["sheet"] and digits(e.get("cell")) == digits(v.get("cell"))
    if e.get("page") != v.get("page"):
        return False
    return any(abs(b[2] - c[2]) < 4 and abs(b[1] - c[1]) < 4 for b in e.get("boxes") or [] for c in v.get("boxes") or [])
