"""pramaan.observation.v1: the findings of one DPR review in a fixed, documented JSON shape.

Another system (a project monitoring portal, eOffice, a data lake) can read this without knowing PRAMAAN. Each observation keeps
its evidence (file, page or cell) and the officer's decision. The schema is JSON Schema 2020-12 and is served beside the export.
"""
from __future__ import annotations

import hashlib
import time
from pathlib import Path

from .evidence import find_file

ID = "pramaan.observation.v1"
SEVERITY = ["Critical", "Major", "Minor", "Advisory"]
STATUS = ["pending_review", "accepted", "rejected", "modified"]
NUM = {"type": ["number", "null"]}
STR = {"type": "string"}

EVIDENCE = {"type": "object", "required": ["file", "document"], "additionalProperties": False, "properties": {
    "document": STR, "file": STR, "page": {"type": ["integer", "null"], "minimum": 1}, "sheet": {"type": ["string", "null"]}, "cell": {"type": ["string", "null"]},
    "table": {"type": ["string", "null"]}, "text": {"type": ["string", "null"]},
    "boxes": {"type": "array", "description": "rectangles on the page in PDF points: [page, x0, y0, x1, y1]", "items": {"type": "array", "items": {"type": "number"}}}}}
OBSERVATION = {"type": "object", "additionalProperties": False,
               "required": ["id", "rule", "title", "text", "severity", "area", "chainage", "requirement", "action", "evidence", "machine_generated", "decision"],
               "properties": {
                   "id": STR, "rule": {"type": "object", "required": ["id", "title"], "properties": {"id": STR, "title": STR}},
                   "title": STR, "text": STR, "action": STR,
                   "severity": {"enum": SEVERITY, "description": "as the rule raised it"},
                   "area": {"type": "object", "required": ["key", "label"], "properties": {"key": STR, "label": STR}},
                   "chainage": {"type": "object", "required": ["from_m", "to_m"], "properties": {"from_m": NUM, "to_m": NUM}},
                   "found": {}, "expected": {},
                   "requirement": {"type": "object", "required": ["code", "clause", "title"], "properties": {"code": STR, "clause": STR, "title": STR}},
                   "confidence": {"type": "number", "minimum": 0, "maximum": 1},
                   "machine_generated": {"type": "boolean"},
                   "evidence": {"type": "array", "items": EVIDENCE},
                   "decision": {"type": "object", "required": ["status", "severity"], "properties": {
                       "status": {"enum": STATUS}, "severity": {"enum": SEVERITY, "description": "after the officer, if changed"},
                       "officer": {"type": ["string", "null"]}, "comment": {"type": ["string", "null"]}, "at": {"type": ["string", "null"], "format": "date-time"}}}}}
SCHEMA = {"$schema": "https://json-schema.org/draft/2020-12/schema", "$id": ID, "title": "PRAMAAN DPR review findings", "type": "object",
          "required": ["schema", "generated_at", "generator", "dpr", "observations"], "additionalProperties": False,
          "properties": {
              "schema": {"const": ID}, "generated_at": {"type": "string", "format": "date-time"},
              "generator": {"type": "object", "required": ["name", "engine"], "properties": {"name": STR, "engine": STR}},
              "dpr": {"type": "object", "required": ["id", "name", "synthetic", "documents"], "properties": {
                  "id": STR, "name": STR, "synthetic": {"type": "boolean", "description": "true for a DPR PRAMAAN generated for demonstration"},
                  "documents": {"type": "array", "items": {"type": "object", "required": ["file", "role", "sha256"], "properties": {
                      "file": STR, "role": STR, "pages": {"type": ["integer", "null"]}, "sha256": {"type": ["string", "null"], "pattern": "^[0-9a-f]{64}$"}}}}}},
              "summary": {"type": "object"},
              "observations": {"type": "array", "items": OBSERVATION}}}


def _iso(ts: float | None) -> str | None:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts)) if ts else None


def _sha(name: str, cid: str) -> str | None:
    p = find_file(name, cid)
    if not p:
        return None
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def export(cid: str, review: dict, reviews: dict, engine: str, synthetic: bool) -> dict:
    obs = []
    for o in review["observations"]:
        rv = reviews.get(o["id"]) or {}
        obs.append({
            "id": o["id"], "rule": {"id": o["rule_id"], "title": o["rule_title"]}, "title": o["title"], "text": o["observation"], "action": o["action"],
            "severity": o["severity"], "area": {"key": o["area"], "label": o["area_label"]}, "chainage": {"from_m": o["ch_from"], "to_m": o["ch_to"]},
            "found": o.get("extracted"), "expected": o.get("expected"),
            "requirement": {k: o["requirement"].get(k, "") for k in ("code", "clause", "title")}, "confidence": o.get("confidence", 1.0), "machine_generated": bool(o.get("machine_generated", True)),
            "evidence": [{"document": e.get("doc_title") or e.get("doc") or "", "file": e.get("file") or "", "page": e.get("page"), "sheet": e.get("sheet"), "cell": e.get("cell"),
                          "table": e.get("table"), "text": e.get("row_text"), "boxes": [list(b) for b in e.get("boxes") or [] if isinstance(b, (list, tuple)) and len(b) == 5]}
                         for e in o["evidence"] if e.get("file")],
            "decision": {"status": rv.get("status") or o["status"], "severity": rv.get("severity") or o["severity"], "officer": rv.get("officer"), "comment": rv.get("comment") or None, "at": _iso(rv.get("updated"))}})
    pkg = review["package"]
    return {"schema": ID, "generated_at": _iso(time.time()), "generator": {"name": "PRAMAAN", "engine": engine},
            "dpr": {"id": cid, "name": pkg["name"], "synthetic": synthetic,
                    "documents": [{"file": d["file"], "role": d["role"], "pages": d.get("pages"), "sha256": _sha(d["file"], cid)} for d in pkg["documents"]]},
            "summary": review.get("summary") or {}, "observations": obs}


def validate(doc, schema: dict = SCHEMA, at: str = "$") -> list[str]:
    """the part of JSON Schema this schema uses; enough to test the export without another package"""
    errs = []
    t = schema.get("type")
    kinds = {"object": dict, "array": list, "string": str, "boolean": bool, "null": type(None), "integer": int, "number": (int, float)}
    if t:
        ok = any(isinstance(doc, kinds[k]) and not (k in ("integer", "number") and isinstance(doc, bool)) for k in (t if isinstance(t, list) else [t]))
        if not ok:
            return [f"{at}: expected {t}, got {type(doc).__name__}"]
    if "const" in schema and doc != schema["const"]:
        errs.append(f"{at}: must be {schema['const']}")
    if "enum" in schema and doc not in schema["enum"]:
        errs.append(f"{at}: {doc!r} not one of {schema['enum']}")
    if isinstance(doc, (int, float)) and not isinstance(doc, bool):
        if "minimum" in schema and doc < schema["minimum"] or "maximum" in schema and doc > schema["maximum"]:
            errs.append(f"{at}: {doc} out of range")
    if isinstance(doc, str) and "pattern" in schema:
        import re
        if not re.match(schema["pattern"], doc):
            errs.append(f"{at}: does not match {schema['pattern']}")
    if isinstance(doc, dict):
        errs += [f"{at}: missing {k}" for k in schema.get("required", []) if k not in doc]
        props = schema.get("properties", {})
        if schema.get("additionalProperties") is False:
            errs += [f"{at}: unexpected {k}" for k in doc if k not in props]
        for k, v in doc.items():
            if k in props:
                errs += validate(v, props[k], f"{at}.{k}")
    if isinstance(doc, list) and "items" in schema:
        for i, v in enumerate(doc):
            errs += validate(v, schema["items"], f"{at}[{i}]")
    return errs
