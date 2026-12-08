"""Writes a finding up as memo text. A local model may word it; the verifier decides whether that wording is used."""
from __future__ import annotations

import hashlib
import json
import threading
import time

from .. import db, localllm
from .verify import verify, verify_action

VERSION = 2
_busy = threading.Lock()         # one draft at a time: two would not fit in the memory of a small laptop

SCHEMA = {"type": "object", "properties": {"observation": {"type": "string"}, "action": {"type": "string"}}, "required": ["observation", "action"]}
SYSTEM = """You write observations for an NHAI memo to a highway consultant, in formal plain English.
Use only the facts given. Copy every number, unit, chainage, clause and document name exactly as written. Add no number, name, cause or opinion of your own. Do not convert or round a number. Stay close to the wording given.
Reply in JSON:
"observation": at most three short sentences saying what was found, then the requirement it is checked against.
"action": one sentence, starting with "The Consultant shall", followed by the action exactly as given."""

# one worked example steers a small model better than more rules do; nothing in it is from a DPR
EXAMPLE = ("""Finding: Footpath narrower than the schedule
Details: Drawing X shows a footpath of 1.2 m. The schedule asks for 1.5 m.
Found in: Drawing X
Requirement: Contract schedule, Cl. 9 (Footpaths)
Action: Widen the footpath or amend the schedule.""",
           json.dumps({"observation": "It is observed that Drawing X shows a footpath of 1.2 m, whereas the schedule asks for 1.5 m. This does not meet the requirement of the Contract schedule, Cl. 9 (Footpaths).",
                       "action": "The Consultant shall widen the footpath or amend the schedule."}))


def facts(o: dict) -> str:
    req = o.get("requirement") or {}
    docs = "; ".join(dict.fromkeys(f"{e.get('doc_title') or e.get('doc')}{', page ' + str(e['page']) if e.get('page') else ''}" for e in o.get("evidence", [])[:3]))
    return "\n".join((f"Finding: {o['title']}", f"Details: {o['observation']}", f"Found in: {docs}",
                      f"Requirement: {req.get('code', '')}, {req.get('clause', '')} ({req.get('title', '')})", f"Action: {o['action']}"))


def template(o: dict) -> dict:
    req = o.get("requirement") or {}
    ref = ", ".join(x for x in (req.get("code"), req.get("clause")) if x)
    return {"observation": o["observation"] + (f" Requirement: {ref}{' (' + req['title'] + ')' if req.get('title') else ''}." if ref else ""),
            "action": f"Action for the Consultant: {o['action']}"}


def _hash(o: dict) -> str:
    return hashlib.sha256(f"{VERSION}|{facts(o)}|{o.get('extracted')}|{o.get('expected')}".encode()).hexdigest()[:16]


def _parse(raw: str) -> dict | None:
    try:
        d = json.loads(raw)
        t = {k: " ".join(d[k].split()) for k in ("observation", "action")}
    except (ValueError, KeyError, TypeError, AttributeError):
        return None
    # a long reply is padding, and padding is where a small model starts to guess
    return t if all(len(v) >= 20 for v in t.values()) and len(t["observation"].split()) <= 110 and len(t["action"].split()) <= 60 else None


def _check(t: dict, o: dict) -> dict:
    """the two parts are judged apart: a good observation is kept even when its action has to be the rule's own"""
    return {"observation": verify(t["observation"], o), "action": verify_action(t["action"], o)}


def draft(o: dict) -> dict:
    """the memo text to show now: the model's, if one is saved and still passes, else the template"""
    saved = db.get_draft(o["id"], _hash(o))
    llm = localllm.status()
    out = {"source": "template", **template(o), "llm": llm, "model": None, "checked": [], "problems": [], "rejected": None, "written": None, "parts": {"observation": "rule", "action": "rule"}}
    if not saved:
        return out
    out["model"], out["written"] = saved["model"], saved["ts"]
    t = _parse(saved["text"])
    if t is None:
        return {**out, "problems": [{"text": "", "why": "the model's reply was too long or could not be read"}]}
    v = _check(t, o)          # checked again on every read, so a stricter verifier applies to old drafts too
    used = {k: t[k] if v[k]["ok"] else out[k] for k in v}
    bad = [p for k in v for p in v[k]["problems"]]
    out["parts"] = {k: "model" if v[k]["ok"] else "rule" for k in v}
    if not v["observation"]["ok"]:
        return {**out, "problems": v["observation"]["problems"], "rejected": t, "parts": {"observation": "rule", "action": "rule"}}
    checked = [c for k in v if v[k]["ok"] for c in v[k]["checked"]]
    return {**out, "source": "model", **used, "checked": checked, "problems": bad}


def write(o: dict) -> dict:
    """ask the local model for a draft, once more if the first fails the check, and save what it wrote"""
    llm = localllm.status()
    if not llm["ready"]:
        return draft(o)
    with _busy:
        msgs = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": EXAMPLE[0]}, {"role": "assistant", "content": EXAMPLE[1]}, {"role": "user", "content": facts(o)}]
        raw, best = "", None
        try:
            for temp in (0.0, 0.4):
                raw = localllm.ask(llm["model"], msgs, SCHEMA, temp)
                t = _parse(raw)
                v = _check(t, o) if t else None
                if v and all(p["ok"] for p in v.values()):
                    best = raw
                    break
                if v and v["observation"]["ok"]:
                    best = best or raw
                if v:
                    bad = ", ".join(f"'{p['text']}'" for k in v for p in v[k]["problems"][:4])
                    msgs = msgs[:4] + [{"role": "assistant", "content": raw}, {"role": "user", "content": f"Write it again without {bad}: that is not in the facts."}]
        except Exception:
            if not raw:
                return {**draft(o), "llm": {**llm, "reason": "The local model did not answer."}}
        db.set_draft(o["id"], _hash(o), llm["model"], best or raw, time.time())
    return draft(o)
