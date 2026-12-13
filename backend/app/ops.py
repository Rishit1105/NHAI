"""Running PRAMAAN in an office: backups that restore, and figures a monitoring system can read.

A backup is one .tar.gz holding everything PRAMAAN cannot rebuild by itself:
  pramaan.db     officers' decisions, the hash-chained audit, users, settings, intake and DPR details, clause register
  uploads/       packages received by upload or through the inbox, and their reviews
  rulepacks/     rule packs the office has written
  manifest.json  each file's SHA-256, the build, and the audit chain's state when it was taken
The database is copied with SQLite's online backup, so a backup can run while officers work. Reviews of the built-in DPRs,
the warehouse and caches are left out: PRAMAAN rebuilds them. A backup holds DPR files, so it goes only to a disk or share
the office controls (PRAMAAN_BACKUP_DIR), never off the network.

Restore checks every hash first and the audit chain afterwards; a damaged archive is refused before anything is touched.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import sqlite3
import tarfile
import tempfile
import threading
import time
from pathlib import Path

from . import db
from .config import DATA

KEEP = int(os.environ.get("PRAMAAN_BACKUP_KEEP", "14"))
STARTED = time.time()


def _sha(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def backup_dir() -> Path | None:
    v = os.environ.get("PRAMAAN_BACKUP_DIR")
    return Path(v) if v else None


def backup(dest: Path, data: Path = DATA, db_path: Path | None = None) -> dict:
    dest.mkdir(parents=True, exist_ok=True)
    db_path = db_path or Path(db.DB_PATH)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    out = dest / f"pramaan-backup-{stamp}.tar.gz"
    with tempfile.TemporaryDirectory() as tmp:
        snap = Path(tmp) / "pramaan.db"
        src = sqlite3.connect(db_path)
        dst = sqlite3.connect(snap)
        with dst:
            src.backup(dst)                     # consistent copy while the server keeps writing
        src.close(); dst.close()
        files = {"pramaan.db": snap}
        for folder in ("uploads", "rulepacks"):
            for p in sorted((data / folder).rglob("*")) if (data / folder).is_dir() else []:
                if p.is_file():
                    files[str(p.relative_to(data))] = p
        chain = db.verify()
        from .twin.model import engine_version
        manifest = {"made": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "engine": engine_version(), "audit": {"ok": chain["ok"], "rows": chain["rows"], "head": chain["head"]},
                    "files": {k: {"sha256": _sha(p), "bytes": p.stat().st_size} for k, p in files.items()}}
        part = out.with_suffix(".part")
        with tarfile.open(part, "w:gz") as t:
            m = json.dumps(manifest, indent=1).encode()
            ti = tarfile.TarInfo("manifest.json"); ti.size = len(m); ti.mtime = int(time.time())
            t.addfile(ti, io.BytesIO(m))
            for k, p in files.items():
                t.add(p, arcname=k)
        part.rename(out)
    for old in sorted(dest.glob("pramaan-backup-*.tar.gz"))[:-KEEP]:     # keep the last KEEP backups
        old.unlink()
    db.log("backup made", {"file": out.name, "files": len(manifest["files"]), "bytes": out.stat().st_size, "audit_rows": chain["rows"]}, "PRAMAAN")
    return {"file": str(out), "bytes": out.stat().st_size, "files": len(manifest["files"]), "audit": manifest["audit"]}


def check(archive: Path) -> dict:
    """read an archive and check every file against its manifest, without restoring"""
    with tarfile.open(archive, "r:gz") as t:
        manifest = json.load(t.extractfile("manifest.json"))
        bad = []
        names = {m.name for m in t.getmembers() if m.isfile()}
        for k, v in manifest["files"].items():
            if k not in names:
                bad.append(f"{k}: missing")
                continue
            if hashlib.sha256(t.extractfile(k).read()).hexdigest() != v["sha256"]:
                bad.append(f"{k}: changed")
        unsafe = [n for n in names if n.startswith("/") or ".." in Path(n).parts]
    return {"ok": not bad and not unsafe, "bad": bad + [f"{n}: unsafe path" for n in unsafe], "manifest": manifest}


def restore(archive: Path, data: Path = DATA, db_path: Path | None = None) -> dict:
    """put a backup back. The current state is moved aside first (data/restore-<time>/), so a restore can be undone."""
    c = check(archive)
    if not c["ok"]:
        raise ValueError("backup damaged: " + "; ".join(c["bad"][:5]))
    db_path = db_path or Path(db.DB_PATH)
    aside = data / f"restore-{time.strftime('%Y%m%d-%H%M%S')}"
    aside.mkdir(parents=True)
    if db_path.exists():
        shutil.move(str(db_path), aside / "pramaan.db")
    for folder in ("uploads", "rulepacks"):
        if (data / folder).exists():
            shutil.move(str(data / folder), aside / folder)
    with tarfile.open(archive, "r:gz") as t:
        for m in t.getmembers():
            if not m.isfile() or m.name == "manifest.json":
                continue
            target = db_path if m.name == "pramaan.db" else data / m.name
            target.parent.mkdir(parents=True, exist_ok=True)
            with t.extractfile(m) as f, open(target, "wb") as o:
                shutil.copyfileobj(f, o)
    for folder in ("uploads", "rulepacks"):
        (data / folder).mkdir(exist_ok=True)
    chain = db.verify()
    db.log("backup restored", {"file": Path(archive).name, "made": c["manifest"]["made"], "previous_state": aside.name}, "PRAMAAN")
    return {"restored": len(c["manifest"]["files"]), "made": c["manifest"]["made"], "audit_ok": chain["ok"], "audit_rows": chain["rows"], "previous_state": str(aside)}


def nightly():
    """when PRAMAAN_BACKUP_DIR is set, back up once a day at PRAMAAN_BACKUP_HOUR (default 02, server time)"""
    dest = backup_dir()
    if not dest:
        return
    hour = int(os.environ.get("PRAMAAN_BACKUP_HOUR", "2"))

    def loop():
        last = None
        while True:
            now = time.localtime()
            if now.tm_hour == hour and last != now.tm_yday:
                try:
                    backup(dest)
                except Exception as e:
                    db.log("backup failed", {"error": f"{type(e).__name__}: {e}"[:200]}, "PRAMAAN")
                last = now.tm_yday
            time.sleep(300)
    threading.Thread(target=loop, daemon=True, name="pramaan-backup").start()


def last_backup() -> dict | None:
    d = backup_dir()
    files = sorted(d.glob("pramaan-backup-*.tar.gz")) if d and d.is_dir() else []
    return {"file": files[-1].name, "age_h": round((time.time() - files[-1].stat().st_mtime) / 3600, 1), "count": len(files)} if files else None


def metrics(jobs: dict, reviews: dict, intake_rows: list[dict], rules: int) -> str:
    """Prometheus text format: NIC's monitoring (Prometheus, Grafana, Zabbix's Prometheus check) reads it as it is"""
    from collections import Counter
    from . import privacy
    st = Counter(j.get("status") for j in jobs.values())
    dec = Counter(r.get("status") for r in reviews.values())
    ins = Counter(r["status"] for r in intake_rows)
    chain = db.verify()
    lb = last_backup()
    lines = []

    def g(name, help_, value, labels=None, kind="gauge"):
        if not any(l.startswith(f"# HELP {name} ") for l in lines):
            lines.extend([f"# HELP {name} {help_}", f"# TYPE {name} {kind}"])
        lab = "{" + ",".join(f'{k}="{v}"' for k, v in (labels or {}).items()) + "}" if labels else ""
        lines.append(f"{name}{lab} {value}")

    g("pramaan_up", "1 while the server answers", 1)
    g("pramaan_uptime_seconds", "seconds since the server started", round(time.time() - STARTED))
    g("pramaan_rules", "rules loaded", rules)
    for s in ("running", "done", "error"):
        g("pramaan_jobs", "review jobs since start, by state", st.get(s, 0), {"state": s})
    for s in ("accepted", "rejected", "modified"):
        g("pramaan_decisions", "officer decisions on findings, by kind", dec.get(s, 0), {"kind": s})
    for s in ("reviewing", "reviewed", "failed"):
        g("pramaan_intake_submissions", "submissions taken from the inbox, by state", ins.get(s, 0), {"state": s})
    g("pramaan_audit_rows", "rows in the hash-chained audit", chain["rows"])
    g("pramaan_audit_chain_ok", "1 when every audit row follows from the one before", int(chain["ok"]))
    g("pramaan_offline", "1 when outbound connections are blocked", int(privacy.locked()))
    g("pramaan_backup_configured", "1 when nightly backups are on", int(backup_dir() is not None))
    if lb:
        g("pramaan_backup_age_hours", "hours since the newest backup", lb["age_h"])
    du = shutil.disk_usage(DATA)
    g("pramaan_disk_free_bytes", "free space where PRAMAAN keeps its data", du.free)
    return "\n".join(lines) + "\n"
