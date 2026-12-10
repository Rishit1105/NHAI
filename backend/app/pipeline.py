"""End-to-end DPR review pipeline: discover → classify → extract → validate → observe."""
from __future__ import annotations

import re
import time
from pathlib import Path

import pymupdf

from . import coverage
from .config import DOC_ROLES, SAMPLES
from .drawings import read_drawings
from .extract.reports import (extract_alignment, extract_cost_workbook, extract_curve_report, extract_dpr_main,
                              extract_pavement_report, extract_traffic_report)
from .extract.schedules import extract_schedule_a, extract_schedule_b, extract_schedule_d, extract_tcs_schedule
from .ingest.pdfdoc import load_pdf
from .rules.engine import RULES, run_rules
from .twin.model import is_synthetic

NAME_RULES = [
    (r"schedule[\s_-]*a\b", "schedule_a"), (r"schedule[\s_-]*b\b", "schedule_b"), (r"schedule[\s_-]*c\b", "schedule_c"),
    (r"schedule[\s_-]*d\b", "schedule_d"), (r"tcs\s*schedule", "tcs_schedule"), (r"\btcs\b", "tcs_drawings"),
    (r"main\s*report|draft\s*dpr", "dpr_main"), (r"pavement", "pavement_report"), (r"traffic", "traffic_report"),
    (r"cost\s*estimate|boq|abstract", "cost_estimate"), (r"curve\s*report", "curve_report"),
    (r"alignment.*\.(kmz|kml)$|\.(kmz|kml)$", "alignment_kml"), (r"road\s*furniture", "furniture_drawings"),
    (r"plan\s*(&|and)\s*profile", "plan_profile"), (r"\bgads?\b|general\s*arrangement|\bdrawings?\b", "gad_drawings"), (r"patsc.*\.pptx$|\.pptx$", "patsc_ppt"),
]
CONTENT_RULES = [
    (r"SCHEDULE\s*-\s*A\b.*SITE OF THE PROJECT", "schedule_a"), (r"SCHEDULE\s*[–-]\s*B\b", "schedule_b"),
    (r"Schedule-C\s*\(Project Facilities\)", "schedule_c"), (r"SCHEDULE\s*[–-]\s*D", "schedule_d"),
    (r"DETAILED PROJECT REPORT", "dpr_main"), (r"Pavement Design", "pavement_report"), (r"Traffic Survey", "traffic_report"),
    (r"General Arrangement Drawing", "gad_drawings"),
]


def classify(path: Path) -> str:
    name = path.name.lower()
    for pat, role in NAME_RULES:
        if re.search(pat, name):
            return role
    if path.suffix.lower() == ".pdf":
        try:
            d = pymupdf.open(path)
            txt = "".join(d[i].get_text() for i in range(min(3, d.page_count)))
            for pat, role in CONTENT_RULES:
                if re.search(pat, txt, re.I | re.S):
                    return role
        except Exception:
            pass
    return "unknown"


def _content(p: Path) -> dict | None:
    try:
        from .doc_classifier import predict
        return predict(p)
    except Exception:
        return None


def _emitter(progress):
    """progress callbacks that take keyword data get it; older three-argument ones get only stage, fraction, message"""
    if progress is None:
        return lambda *a, **k: None
    import inspect
    try:
        takes = any(p.kind == p.VAR_KEYWORD for p in inspect.signature(progress).parameters.values())
    except (TypeError, ValueError):
        takes = False
    return progress if takes else (lambda stage, frac, msg, **_: progress(stage, frac, msg))


def discover(folder: Path) -> list[dict]:
    out = []
    for p in sorted(folder.rglob("*")):
        if p.is_file() and p.suffix.lower() in (".pdf", ".xlsx", ".kmz", ".kml", ".pptx"):
            if "kml" in p.parts and p.suffix.lower() == ".kml":
                continue
            role = classify(p)
            by = "name"
            guess = _content(p) if p.suffix.lower() in (".pdf", ".xlsx") else None
            if role == "unknown" and guess and guess["sure"]:
                role, by = guess["role"], "content"
            pages = None
            if p.suffix.lower() == ".pdf":
                try:
                    pages = pymupdf.open(p).page_count
                except Exception:
                    pass
            out.append({"path": str(p), "file": p.name, "role": role, "role_label": DOC_ROLES.get(role, role),
                        "size": p.stat().st_size, "pages": pages, "ext": p.suffix.lower().lstrip("."), "classified_by": by,
                        "content_role": guess["role"] if guess else None, "content_confidence": guess["confidence"] if guess else None,
                        "mismatch": bool(guess and guess["sure"] and by == "name" and guess["role"] != role)})
    return out


def build_gazetteer(sch_a: dict, docs: dict) -> set[str]:
    """place names used by the project's own schedules; a place in the estimate that is not one of them is suspect"""
    g: set[str] = set()
    for role in ("schedule_a", "schedule_b"):
        for t in getattr(docs.get(role), "tokens", []):
            g.update(w.lower() for w in re.findall(r"\b[A-Z][a-z]{3,}\b", t.text))
    return g


def run_review(folder: Path | None = None, progress=None, files: list[dict] | None = None, cid: str = "nh753b", name: str | None = None) -> dict:
    t0 = time.time()
    folder = folder or SAMPLES
    files = files or discover(folder)
    emit = _emitter(progress)
    for i, f in enumerate(files):
        emit("classify", (i + 1) / max(1, len(files)), f"{f['file']} → {f.get('role_label') or f['role']}",
             file=f["file"], role=f["role"], role_label=f.get("role_label"), pages=f.get("pages"), ext=f.get("ext"), by=f.get("classified_by"))
    emit("discover", 1.0, f"{len(files)} documents found")

    data: dict = {}
    docs: dict = {}
    inventory = []
    timings = {}
    for i, f in enumerate(files):
        role, path = f["role"], Path(f["path"])
        t1 = time.time()
        emit("extract", i / max(1, len(files)), f"Reading {f['file']}")
        try:
            if role in ("schedule_a", "schedule_b", "schedule_d", "tcs_schedule", "dpr_main", "pavement_report", "traffic_report"):
                doc = load_pdf(str(path), role)
                docs[role] = doc
                fn = {"schedule_a": extract_schedule_a, "schedule_b": extract_schedule_b, "schedule_d": extract_schedule_d,
                      "tcs_schedule": extract_tcs_schedule, "dpr_main": extract_dpr_main, "pavement_report": extract_pavement_report,
                      "traffic_report": extract_traffic_report}[role]
                data[role] = fn(doc)
            elif role in ("gad_drawings", "tcs_drawings"):
                got, old = read_drawings(path, role), data.get(role)
                if old:     # a drawings volume often comes as several files
                    got = {"sheets": old["sheets"] + got["sheets"], "index": old["index"] + got["index"], "ocr_note": old["ocr_note"] or got["ocr_note"]}
                data[role] = got
            elif role == "cost_estimate":
                data[role] = extract_cost_workbook(path)
            elif role == "curve_report":
                data[role] = extract_curve_report(path)
            elif role == "alignment_kml":
                data[role] = extract_alignment(path)
        except Exception as e:  # keep going, report per-file error
            f["error"] = f"{type(e).__name__}: {e}"
        timings[f["file"]] = round(time.time() - t1, 2)
        ents = _count_entities(data.get(role))
        inventory.append({**f, "entities": ents, "seconds": timings[f["file"]]})
        emit("extract", (i + 1) / max(1, len(files)), f"Read {f['file']}", file=f["file"], role=role,
             entities=sum(ents.values()) if ents else 0, seconds=timings[f["file"]], error=f.get("error"))
    emit("extract", 1.0, "Extraction complete")

    data["seismic"] = {"statements": _seismic(files, docs)}
    data["gazetteer"] = build_gazetteer(data.get("schedule_a"), docs)
    emit("validate", 0.0, f"Running {len(RULES)} rule families")
    tracked = coverage.track({k: v for k, v in data.items() if k != "gazetteer"})
    res = run_rules({**tracked, "gazetteer": data["gazetteer"]}, progress=lambda k, n, r, st=None: emit(
        "validate", k / n, f"{r.id} · {r.title}", rule=r.id, title=r.title, area=r.area,
        checks=(st or {}).get("checks"), passed=(st or {}).get("passed"), found=(st or {}).get("observations")))
    emit("observe", 1.0, f"{len(res['observations'])} observations generated")
    if cid != "nh753b":  # keep ids unique across corridors (officer decisions are stored by id)
        import hashlib
        for o in res["observations"]:
            o["id"] = "OBS-" + hashlib.sha1(f"{cid}|{o['id']}".encode()).hexdigest()[:8].upper()

    # chapter on every piece of evidence, then the seven-point evidence gate and the reason for the severity
    from . import chapters, grounding
    try:
        chapters.annotate(res["observations"], {f["file"]: f["path"] for f in files if f.get("path")})
    except Exception:  # a heading the outline cannot read never stops a review
        pass
    for o in res["observations"]:
        o["grounding"] = grounding.ground(o)
        o["severity_why"] = grounding.why(o)
    groups = grounding.group(res["observations"])
    # the cross-document matrix and the findings, one event each, so the live view can show them as they settle
    try:
        from .consistency import build_matrix
        m = build_matrix(_public(data))
        conflicts = [r for r in m["rows"] if r.get("status") == "conflict"]
        for k, r in enumerate(conflicts):
            emit("crosscheck", (k + 1) / len(conflicts), f"{r['label']} disagrees across documents", param=r["label"],
                 values=[{"doc": c, "value": cell.get("display"), "odd": c in (r.get("odd") or [])} for c, cell in r["cells"].items()])
        emit("crosscheck", 1.0, f"{len(m['rows'])} parameters compared, {len(conflicts)} disagree", rows=len(m["rows"]), conflicts=len(conflicts))
    except Exception:
        pass
    sev = {"Critical": 0, "Major": 1, "Minor": 2, "Advisory": 3}
    obs_sorted = sorted(res["observations"], key=lambda o: sev.get(o["severity"], 9))
    for k, o in enumerate(obs_sorted):
        ev = (o.get("evidence") or [{}])[0]
        emit("observe", (k + 1) / max(1, len(obs_sorted)), o["title"], id=o["id"], severity=o["severity"], rule=o["rule_id"],
             doc=ev.get("doc_title"), page=ev.get("page"), chapter=ev.get("chapter"), ch=o.get("ch_from"),
             points=o["grounding"]["score"])
    emit("write", 1.0, f"{len(res['observations'])} findings fold into {len(groups)} issues", issues=len(groups),
         ungrounded=sum(1 for o in res["observations"] if not o["grounding"]["complete"]))
    cover = coverage.build(files, data, tracked, res["observations"])
    total_pages = sum(f.get("pages") or 0 for f in files)
    return {
        "package": {"name": name or "NH-753B sample DPR", "folder": str(folder),
                    "documents": inventory, "pages": total_pages, "cid": cid, "synthetic": is_synthetic(cid)},
        "extracted": _public(data), "coverage": cover,
        "observations": res["observations"], "groups": groups, "rules": res["rules"], "summary": {
            "issues": len(groups), "ungrounded": sum(1 for o in res["observations"] if not o["grounding"]["complete"]),
            **res["summary"], "documents": len(files), "pages": total_pages, "seconds": round(time.time() - t0, 2),
            "entities": sum(sum(x["entities"].values()) for x in inventory)},
    }


def _seismic(files: list[dict], docs: dict) -> list[dict]:
    """seismic zone statements in the text documents and on the drawings"""
    from .extract.reports import seismic_statements
    out = []
    for role, doc in docs.items():
        out += seismic_statements(doc.page_text, role, doc.title, doc.path.name)
    for f in files:
        if f["role"] in ("gad_drawings", "tcs_drawings") and not f.get("error"):
            try:
                import pymupdf
                with pymupdf.open(f["path"]) as d:
                    out += seismic_statements([pg.get_text() for pg in d], f["role"], f.get("title") or f["file"], f["file"])
            except Exception:
                pass
    return out


def _count_entities(d) -> dict:
    if not isinstance(d, dict):
        return {}
    out = {}
    for k, v in d.items():
        if isinstance(v, list):
            out[k] = len(v)
        elif isinstance(v, dict) and k not in ("ev",):
            out[k] = len(v) if all(isinstance(x, dict) for x in v.values()) else 1
    return out


def _public(data: dict) -> dict:
    """JSON-safe copy without sets."""
    return {k: v for k, v in data.items() if k != "gazetteer"}
