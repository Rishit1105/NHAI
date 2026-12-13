"""Intake: DPR packages that arrive in a shared folder are reviewed without anyone asking, and a resubmission is compared with
the project's previous submission at once.

NHAI receives DPRs as files: from the consultant, through eOffice or on a network share. PRAMAAN watches one folder
(PRAMAAN_INBOX, default backend/data/inbox), which can be a mounted office share:

    inbox/
      NH-16 Chennai-Tada/                  one folder per project
        project.json                       optional: {"name", "office", "piu", "consultant", "contract"}
        2026-11-02 First submission/       one folder per submission, in the order they arrive
          *.pdf, *.xlsx, *.kmz
        2026-12-01 Revision 1/

A submission is taken when it holds DPR files and none has changed for SETTLE seconds, so a half-copied package waits.
It is copied into PRAMAAN's own store, reviewed exactly as an upload is, and, when the project already has a reviewed
submission, compared with it: findings resolved, persisting, new and regressed, and the compliance sheet. Nothing is
moved or deleted in the inbox. Each step is in the audit log; a completed review also fires the office webhooks.
"""
from __future__ import annotations

import json
import os
import shutil
import threading
import time
from pathlib import Path

from . import db
from .config import DATA

SETTLE = float(os.environ.get("PRAMAAN_INBOX_SETTLE", "60"))
EVERY = float(os.environ.get("PRAMAAN_INBOX_EVERY", "30"))
KEEP = {".pdf", ".xlsx", ".xls", ".xlsm", ".kmz", ".kml", ".csv", ".docx"}
META = ("name", "office", "piu", "consultant", "contract")
_lock = threading.Lock()
_runner = None          # set by main: (folder, name) -> (cid, error or None)


def inbox() -> Path:
    return Path(os.environ.get("PRAMAAN_INBOX") or DATA / "inbox")


def init():
    with db._lock, db._conn() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS intake (path TEXT PRIMARY KEY, project TEXT NOT NULL, submission TEXT NOT NULL, cid TEXT, status TEXT NOT NULL,
            message TEXT, files INTEGER, seen REAL NOT NULL, done REAL, prev_cid TEXT, revision TEXT);
        CREATE TABLE IF NOT EXISTS dpr_meta (cid TEXT PRIMARY KEY, project TEXT, office TEXT, piu TEXT, consultant TEXT, contract TEXT, updated REAL);
        """)


def _files(folder: Path) -> list[Path]:
    return [p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in KEEP and not p.name.startswith(("~$", "."))]


def _settled(files: list[Path]) -> bool:
    return bool(files) and time.time() - max(p.stat().st_mtime for p in files) >= SETTLE


def _project_meta(project: Path) -> dict:
    f = project / "project.json"
    try:
        m = json.loads(f.read_text("utf-8")) if f.exists() else {}
    except (OSError, ValueError):
        m = {}
    return {k: (str(m[k])[:120] if m.get(k) else None) for k in META}


def set_meta(cid: str, meta: dict, by: str = "PRAMAAN"):
    init()
    m = {k: (str(meta.get(k)).strip()[:120] if meta.get(k) else None) for k in ("project", "office", "piu", "consultant", "contract")}
    with db._lock, db._conn() as c:
        c.execute("INSERT INTO dpr_meta VALUES (?,?,?,?,?,?,?) ON CONFLICT(cid) DO UPDATE SET project=excluded.project, office=excluded.office, "
                  "piu=excluded.piu, consultant=excluded.consultant, contract=excluded.contract, updated=excluded.updated",
                  (cid, m["project"], m["office"], m["piu"], m["consultant"], m["contract"], time.time()))
    db.log("dpr details set", {"cid": cid, **m}, by)


def meta() -> dict[str, dict]:
    init()
    with db._lock, db._conn() as c:
        return {r["cid"]: {k: r[k] for k in ("project", "office", "piu", "consultant", "contract")} for r in c.execute("SELECT * FROM dpr_meta")}


def rows() -> list[dict]:
    init()
    with db._lock, db._conn() as c:
        out = [dict(r) for r in c.execute("SELECT * FROM intake ORDER BY seen DESC")]
    for r in out:
        r["revision"] = json.loads(r["revision"]) if r["revision"] else None
    return out


def _previous(project: str) -> str | None:
    with db._lock, db._conn() as c:
        r = c.execute("SELECT cid FROM intake WHERE project=? AND status='reviewed' ORDER BY submission DESC, done DESC LIMIT 1", (project,)).fetchone()
    return r["cid"] if r else None


def _record(path: str, **k):
    cols = ", ".join(f"{c}=?" for c in k)
    with db._lock, db._conn() as c:
        c.execute(f"UPDATE intake SET {cols} WHERE path=?", (*k.values(), path))


def scan() -> list[dict]:
    """take every settled submission not seen before; returns what was taken"""
    if _runner is None:
        return []
    init()
    root = inbox()
    if not root.is_dir():
        return []
    taken = []
    with _lock:
        with db._lock, db._conn() as c:
            known = {r["path"] for r in c.execute("SELECT path FROM intake")}
        for project in sorted(p for p in root.iterdir() if p.is_dir() and not p.name.startswith(".")):
            for sub in sorted(p for p in project.iterdir() if p.is_dir() and not p.name.startswith(".")):   # submissions in name order: date them
                key = str(sub.resolve())
                files = _files(sub)
                if key in known or not _settled(files):
                    continue
                with db._lock, db._conn() as c:
                    c.execute("INSERT INTO intake (path, project, submission, status, files, seen) VALUES (?,?,?,?,?,?)",
                              (key, project.name, sub.name, "reviewing", len(files), time.time()))
                db.log("intake taken", {"project": project.name, "submission": sub.name, "files": len(files)}, "PRAMAAN")
                pm = _project_meta(project)
                prev = _previous(project.name)
                cid, err = _runner(sub, f"{pm['name'] or project.name} · {sub.name}")
                if err:
                    _record(key, cid=cid, status="failed", message=err[:300], done=time.time())
                    db.log("intake failed", {"project": project.name, "submission": sub.name, "error": err[:200]}, "PRAMAAN")
                    taken.append({"submission": sub.name, "status": "failed"})
                    continue
                set_meta(cid, {"project": pm["name"] or project.name, **{k: pm[k] for k in ("office", "piu", "consultant", "contract")}})
                rev = None
                if prev:
                    try:
                        from . import revisions
                        d = revisions.compare(prev, cid, db.get_reviews())
                        rev = {"previous": prev, "counts": d["counts"], "asked": d["asked"], "unrelated": d["unrelated"]}
                    except Exception as e:
                        rev = {"previous": prev, "error": f"{type(e).__name__}: {e}"[:200]}
                _record(key, cid=cid, status="reviewed", done=time.time(), prev_cid=prev, revision=json.dumps(rev) if rev else None)
                db.log("intake reviewed", {"project": project.name, "submission": sub.name, "cid": cid, "previous": prev,
                                           "counts": (rev or {}).get("counts")}, "PRAMAAN")
                taken.append({"submission": sub.name, "status": "reviewed", "cid": cid, "previous": prev})
    return taken


def watch():
    """poll the inbox for as long as the server runs"""
    def loop():
        while True:
            try:
                scan()
            except Exception as e:      # a bad package must not stop the watcher
                print(f"[pramaan] intake: {type(e).__name__}: {e}")
            time.sleep(EVERY)
    threading.Thread(target=loop, daemon=True, name="pramaan-intake").start()
