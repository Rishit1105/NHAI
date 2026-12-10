"""The compliance loop: what happens to a finding after the officer accepts it.

An accepted finding is *raised*. The PIU *sends* it to the consultant, the consultant *replies* (in PRAMAAN
or on the reply sheet), the officer *verifies* the reply and *closes* the point, or *re-opens* it and sends it
back. Every move is written to the same hash-chained audit trail as the officer's decisions.

A finding the officer did not accept never enters the loop.
"""
from __future__ import annotations

import io
import json
import time

from . import db

STAGES = ["raised", "sent", "replied", "verified", "closed", "reopened"]
LABEL = {"raised": "Raised", "sent": "Sent to consultant", "replied": "Consultant replied", "verified": "Reply verified",
         "closed": "Closed", "reopened": "Re-opened"}
MOVES = {
    "raised": {"sent"},
    "sent": {"replied"},
    "replied": {"verified", "reopened"},
    "verified": {"closed", "reopened"},
    "reopened": {"sent", "replied"},
    "closed": {"reopened"},
}
ACCEPTED = {"accepted", "modified"}


def init():
    with db._lock, db._conn() as c:
        c.execute("""CREATE TABLE IF NOT EXISTS compliance (
            obs_id TEXT PRIMARY KEY, stage TEXT, reply TEXT, note TEXT, by TEXT, updated REAL, since REAL, rounds INTEGER)""")


def _rows() -> dict:
    init()
    with db._lock, db._conn() as c:
        return {r["obs_id"]: dict(r) for r in c.execute("SELECT * FROM compliance")}


def board(observations: list[dict], reviews: dict, now: float | None = None) -> dict:
    """the accepted findings of one DPR, each with its stage and how long it has sat there"""
    now = now or time.time()
    rows = _rows()
    items = []
    for o in observations:
        rv = reviews.get(o["id"])
        if not rv or rv["status"] not in ACCEPTED:
            continue
        r = rows.get(o["id"]) or {"stage": "raised", "reply": "", "note": "", "by": rv["officer"], "updated": rv["updated"], "since": rv["updated"], "rounds": 0}
        items.append({
            "id": o["id"], "rule_id": o["rule_id"], "title": o["title"], "severity": rv.get("severity") or o["severity"],
            "ch_from": o.get("ch_from"), "ch_to": o.get("ch_to"), "action": o.get("action"),
            "stage": r["stage"], "stage_label": LABEL[r["stage"]], "reply": r["reply"] or "", "note": r["note"] or "",
            "by": r["by"], "updated": r["updated"], "age_days": round((now - (r["since"] or r["updated"])) / 86400, 1),
            "rounds": r["rounds"] or 0, "next": sorted(MOVES[r["stage"]]),
        })
    counts = {s: sum(1 for i in items if i["stage"] == s) for s in STAGES}
    return {"stages": [{"key": s, "label": LABEL[s], "count": counts[s]} for s in STAGES], "items": items,
            "open": sum(1 for i in items if i["stage"] != "closed"), "closed": counts["closed"]}


def move(obs_id: str, stage: str, by: str, reply: str = "", note: str = "", current: str | None = None) -> dict:
    if stage not in STAGES:
        raise ValueError("unknown stage")
    rows = _rows()
    cur = rows.get(obs_id, {}).get("stage") or current or "raised"
    if stage not in MOVES[cur]:
        raise ValueError(f"cannot go from {LABEL[cur]} to {LABEL[stage]}")
    old = rows.get(obs_id) or {}
    rounds = (old.get("rounds") or 0) + (1 if stage == "reopened" else 0)
    now = time.time()
    keep_reply = reply or (old.get("reply") or "")
    with db._lock, db._conn() as c:
        c.execute("INSERT INTO compliance(obs_id,stage,reply,note,by,updated,since,rounds) VALUES(?,?,?,?,?,?,?,?) "
                  "ON CONFLICT(obs_id) DO UPDATE SET stage=excluded.stage, reply=excluded.reply, note=excluded.note, by=excluded.by, "
                  "updated=excluded.updated, since=excluded.since, rounds=excluded.rounds",
                  (obs_id, stage, keep_reply, note, by, now, now, rounds))
        db._append(c, now, obs_id, f"compliance:{stage}", by, json.dumps({"from": cur, "reply": reply, "note": note}))
    return {"obs_id": obs_id, "stage": stage, "from": cur, "rounds": rounds}


HEAD = ["ID", "Severity", "Chainage", "Finding", "Action asked", "Consultant reply", "Revised document / page"]


def sheet(b: dict, cid: str, synthetic: bool) -> bytes:
    """the reply sheet the consultant fills in: one row per open point, only the last two columns unlocked"""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill, Protection
    wb = Workbook()
    ws = wb.active
    ws.title = "Replies"
    ws.append([f"PRAMAAN reply sheet · {cid.upper()}" + (" · SYNTHETIC DPR" if synthetic else "")])
    ws.append(["Fill the two shaded columns and return this file. Do not change the ID column."])
    ws.append(HEAD)
    for c in ws[3]:
        c.font = Font(bold=True)
    fill = PatternFill("solid", fgColor="FFF6D6")
    for i in b["items"]:
        if i["stage"] not in ("sent", "reopened"):
            continue
        ch = "" if i["ch_from"] is None else f"{int(i['ch_from']) // 1000}+{int(i['ch_from']) % 1000:03d}"
        ws.append([i["id"], i["severity"], ch, i["title"], i["action"] or "", i["reply"] if i["stage"] == "reopened" else "", ""])
        for col in (6, 7):
            cell = ws.cell(row=ws.max_row, column=col)
            cell.fill = fill
            cell.protection = Protection(locked=False)
            cell.alignment = Alignment(wrap_text=True, vertical="top")
    for col, w in zip("ABCDEFG", (14, 10, 10, 60, 50, 60, 26)):
        ws.column_dimensions[col].width = w
    ws.protection.sheet = True
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def read_sheet(data: bytes) -> list[dict]:
    """rows with a reply, as {id, reply, ref}; rows left blank are skipped"""
    from openpyxl import load_workbook
    ws = load_workbook(io.BytesIO(data), read_only=True, data_only=True).active
    out, head = [], None
    for row in ws.iter_rows(values_only=True):
        if head is None:
            if row and row[0] == "ID":
                head = [str(x or "") for x in row]
            continue
        rec = dict(zip(head, row))
        reply = str(rec.get("Consultant reply") or "").strip()
        if rec.get("ID") and reply:
            out.append({"id": str(rec["ID"]).strip(), "reply": reply, "ref": str(rec.get("Revised document / page") or "").strip()})
    return out
