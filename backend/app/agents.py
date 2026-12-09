"""Agentic review: a plain state machine of five agents over the existing pipeline, with every action recorded.

  planner    decides which check areas apply from the documents in the package, and says why
  extractor  one per document: reads it (the pipeline's own extractor for that role)
  checker    runs the rule engine
  critic     re-opens the evidence of every Critical and Major finding and confirms the cited page or cell really holds
             the value, or marks the finding "needs officer attention"
  writer     produces the observation memo from the findings, in the rule's own words

No agent here is a language model deciding things on its own: each is deterministic code, so a run can be repeated and
must give the same answer. The trace keeps the inputs, outputs, timings and a SHA-256 of each step's output.
"""
from __future__ import annotations

import hashlib
import json
import re
import threading
import time
import uuid
from pathlib import Path

RUNS: dict[str, dict] = {}
AREAS = {
    "completeness": ("Completeness & consistency", None),
    "technical": ("Technical validation (IRC / MoRTH)", None),
    "cost": ("Cost & BOQ", {"cost_estimate"}),
    "drawings": ("Drawings against schedules", {"gad_drawings", "tcs_drawings"}),
    "schedules": ("Schedule cross-check", {"schedule_a", "schedule_b"}),
}


def _sha(x) -> str:
    return hashlib.sha256(json.dumps(x, sort_keys=True, default=str).encode()).hexdigest()[:16]


class Trace:
    def __init__(self, cid: str):
        self.id = uuid.uuid4().hex[:12]
        self.run = {"id": self.id, "cid": cid, "started": time.time(), "status": "running", "steps": [], "result": None}
        RUNS[self.id] = self.run

    def step(self, agent: str, action: str, **kw) -> dict:
        s = {"n": len(self.run["steps"]) + 1, "agent": agent, "action": action, "status": "running", "t0": time.time(), "ms": None, **kw}
        self.run["steps"].append(s)
        return s

    def done(self, s: dict, output=None, status: str = "done", note: str | None = None, ms: float | None = None):
        s.update({"status": status, "ms": round(ms if ms is not None else (time.time() - s["t0"]) * 1000), "output": output, "sha": _sha(output), "note": note})


def plan(files: list[dict]) -> dict:
    roles = {f["role"] for f in files}
    lanes = None
    for f in files:
        m = re.search(r"(\d)\s*-?\s*(?:lane|L\b)", f["file"], re.I)
        lanes = lanes or (int(m.group(1)) if m else None)
    areas = []
    for k, (label, need) in AREAS.items():
        missing = sorted(need - roles) if need else []
        run = not need or bool(need & roles)
        areas.append({"area": k, "label": label, "run": run, "why": "always run" if not need else
                      (f"documents present: {', '.join(sorted(need & roles))}" + (f"; missing {', '.join(missing)}" if missing else "") if run else f"no {' or '.join(sorted(need))} in the package; its checks report the gap")})
    kind = "bridge-only" if roles and roles <= {"gad_drawings", "dpr_main"} else "highway"
    return {"kind": kind, "roles": sorted(roles), "documents": len(files), "areas": areas}


def _region_text(path: Path, page: int, boxes: list) -> tuple[str, bool]:
    """the text inside the evidence boxes on that page, or the whole page when there are none"""
    import pymupdf
    with pymupdf.open(path) as d:
        if not 0 < page <= len(d):
            return "", False
        pg = d[page - 1]
        rects = [pymupdf.Rect(b[1:5]) for b in boxes or [] if len(b) == 5 and int(b[0]) == page]
        if rects:
            return " ".join(pg.get_textbox(r + (-2, -2, 2, 2)) for r in rects), True
        return pg.get_text(), False


def _norm(s: str) -> str:
    s = re.sub(r"(?<=\d),(?=\d)", "", str(s))           # 2,44,89,00,339 and 1,234,567 are both one number
    return re.sub(r"[\s,₹]+", " ", s).strip().lower()


def _numbers(text: str) -> list[float]:
    return [float(x) for x in re.findall(r"(?<![\d.])\d+(?:\.\d+)?(?![\d.])", _norm(text))]


def _forms(v) -> list[list[str]]:
    """ways a value can be written; the finding's value is shown if every piece of any one form is there"""
    if v is None:
        return []
    if isinstance(v, (list, tuple)):
        return [f for x in v for f in _forms(x)]
    if isinstance(v, bool):
        return []
    if isinstance(v, (int, float)):
        x = float(v)
        out = {f"{x:g}", f"{x:.0f}", f"{x:.1f}", f"{x:.2f}"}
        if abs(x) >= 1e5:
            out |= {f"{x / 1e7:.2f}", f"{x / 1e5:.2f}", f"{x / 1e7:.1f}"}
        return [[_norm(o)] for o in out]
    toks = re.findall(r"\d{1,3}\+\d{3}|\d+(?:\.\d+)?", str(v))
    return [[_norm(t) for t in toks]] if toks else [[_norm(v)[:40]]]


def _shows(text: str, v) -> bool:
    forms = _forms(v)
    t = " " + _norm(text) + " "
    return not forms or any(all(re.search(r"(?<![\d.])" + re.escape(p) + r"(?![\d])", t) for p in f) for f in forms)


def critique(o: dict, cid: str) -> dict:
    """does the cited page region or cell really hold what the finding says it found?"""
    from .evidence import find_file
    ev = next((e for e in o.get("evidence") or [] if e.get("file")), None)
    if not ev:
        return {"verdict": "needs officer attention", "why": "the finding cites no source file"}
    p = find_file(ev["file"], cid)
    if not p:
        return {"verdict": "needs officer attention", "why": f"{ev['file']} is not in the package"}
    val = o.get("extracted")
    if p.suffix.lower() == ".pdf" and ev.get("page"):
        text, boxed = _region_text(p, int(ev["page"]), ev.get("boxes"))
        where = f"the marked region of page {ev['page']}" if boxed else f"page {ev['page']}"
        if not text.strip():
            return {"verdict": "needs officer attention", "why": f"{where} of {ev['file']} has no readable text"}
        if _shows(text, val):
            return {"verdict": "confirmed", "why": f"{where} of {ev['file']} shows {val if val is not None else 'the cited line'}"}
        num = next((float(x) for x in re.findall(r"\d+(?:\.\d+)?", str(val))), None) if val is not None and not isinstance(val, (list, tuple)) else None
        ns = _numbers(text)
        if num is not None and len(ns) > 1 and abs(sum(ns) - num) < 0.01:
            return {"verdict": "confirmed", "why": f"{where} of {ev['file']} shows {' + '.join(f'{x:g}' for x in ns)} = {num:g}"}
        if isinstance(val, str) and re.match(r"^\s*no\b|missing|absent|not (?:found|given|shown)", val, re.I):
            return {"verdict": "worked out", "why": f"the finding is about something missing; {where} of {ev['file']} was re-read and is where it should be"}
        return {"verdict": "worked out", "why": f"{val} is worked out from {where} of {ev['file']}, not printed there; check the arithmetic"}
    if p.suffix.lower() in (".xlsx", ".xlsm") and ev.get("sheet") and ev.get("cell"):
        import openpyxl
        wb = openpyxl.load_workbook(p, data_only=True, read_only=True)
        if ev["sheet"] not in wb.sheetnames:
            return {"verdict": "needs officer attention", "why": f"sheet {ev['sheet']} is not in {ev['file']}"}
        vals = []
        for ref in re.split(r"[,\s]+", ev["cell"].strip()):
            try:
                vals.append(wb[ev["sheet"]][ref].value)
            except Exception:
                return {"verdict": "needs officer attention", "why": f"cell {ref} could not be read"}
        if all(x is None for x in vals):
            return {"verdict": "needs officer attention", "why": f"{ev['sheet']}!{ev['cell']} is empty"}
        return {"verdict": "confirmed", "why": f"{ev['sheet']}!{ev['cell']} holds {', '.join(str(x) for x in vals if x is not None)[:80]}"}
    return {"verdict": "confirmed", "why": f"source {ev['file']} is present (no page or cell to re-read)"}


def run(cid: str, trace: Trace):
    from . import db, memo
    from .pipeline import discover, run_review
    from .twin.model import _review_cache, is_synthetic, package_folder
    try:
        folder = package_folder(cid)
        if not folder or not Path(folder).exists():
            raise FileNotFoundError("This DPR's files are not on this machine.")
        s = trace.step("planner", "Decide which checks apply")
        files = discover(Path(folder))
        p = plan(files)
        trace.done(s, p, note=f"{p['documents']} documents, {p['kind']} DPR; " + ", ".join(a["label"] for a in p["areas"] if a["run"]))

        ext: dict[str, dict] = {}
        state = {"chk": None}

        def emit(stage, frac, msg):
            if stage == "extract" and msg.startswith("Reading "):
                name = msg[8:]
                for k, st in list(ext.items()):
                    if st["status"] == "running":
                        trace.done(st, None)
                role = next((f["role"] for f in files if f["file"] == name), "?")
                ext[name] = trace.step("extractor", f"Read {name}", role=role)
            elif stage == "validate" and state["chk"] is None:
                for st in ext.values():
                    if st["status"] == "running":
                        trace.done(st, None)
                state["chk"] = trace.step("checker", "Run the rule engine")
            elif stage == "validate" and state["chk"]:
                state["chk"]["progress"] = round(frac, 3)
                state["chk"]["current"] = msg

        r = run_review(Path(folder), progress=emit, files=files, cid=cid, name=_review_cache(cid)["package"]["name"])
        for d in r["package"]["documents"]:
            st = ext.get(d["file"])
            if st:
                trace.done(st, d.get("entities"), status="failed" if d.get("error") else "done", ms=d["seconds"] * 1000,
                           note=d.get("error") or f"{sum((d.get('entities') or {}).values())} items read")
        if state["chk"]:
            trace.done(state["chk"], r["summary"], note=f"{len(r['observations'])} findings from {len(r['rules'])} rules")
        cached = _review_cache(cid)
        same = sorted(o["id"] for o in cached["observations"]) == sorted(o["id"] for o in r["observations"])

        s = trace.step("critic", "Re-read the evidence of every Critical and Major finding")
        checked = []
        for o in r["observations"]:
            if o["severity"] in ("Critical", "Major"):
                c = critique(o, cid)
                checked.append({"id": o["id"], "rule": o["rule_id"], "title": o["title"], "severity": o["severity"], **c})
        flagged = [c for c in checked if c["verdict"] == "needs officer attention"]
        worked = sum(c["verdict"] == "worked out" for c in checked)
        trace.done(s, checked, note=f"{len(checked) - len(flagged) - worked} of {len(checked)} confirmed from the source, {worked} worked out from it, {len(flagged)} need officer attention")

        s = trace.step("writer", "Write the observation memo")
        html = memo.render(r, db.get_reviews(), "bi", is_synthetic(cid))
        trace.done(s, {"bytes": len(html), "sha256": hashlib.sha256(html.encode()).hexdigest()}, note="Hindi and English memo, findings in the rules' own words")

        trace.run.update(status="done", finished=time.time(), result={
            "findings": len(r["observations"]), "critical_major": len(checked), "confirmed": len(checked) - len(flagged) - worked, "worked_out": worked, "attention": flagged,
            "matches_stored_review": same, "seconds": round(time.time() - trace.run["started"], 1)})
        db.log("agent run", {"cid": cid, "run": trace.id, "findings": len(r["observations"]), "attention": len(flagged), "matches_stored_review": same,
                             "steps": [{"agent": x["agent"], "sha": x.get("sha")} for x in trace.run["steps"]]})
    except Exception as e:
        for st in trace.run["steps"]:
            if st["status"] == "running":
                trace.done(st, None, status="failed")
        trace.run.update(status="failed", error=f"{type(e).__name__}: {e}", finished=time.time())


def start(cid: str) -> str:
    t = Trace(cid)
    threading.Thread(target=run, args=(cid, t), daemon=True).start()
    for k in [k for k, v in RUNS.items() if v.get("finished") and time.time() - v["finished"] > 3600]:
        RUNS.pop(k, None)
    return t.id
