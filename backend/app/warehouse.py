"""A small star-schema warehouse of every DPR review, in SQLite, with saved read-only queries.

Tables (one row per ...):
  dim_dpr         DPR: corridor, consultant, length, synthetic or not
  dim_rule        rule: title, area, code and clause it checks against
  fact_finding    finding: severity raised, severity and status after the officer, chainage
  fact_check      rule run on a DPR: items checked, passed, findings
  fact_boq_item   bill of quantities line: unit, quantity, rate, amount
  fact_decision   officer decision in the audit record

It is rebuilt from the review caches whenever one of them is newer. Queries run on a read-only connection that only allows
SELECT, with a time limit and a row limit.
"""
from __future__ import annotations

import json
import re
import sqlite3
import threading
import time
from pathlib import Path

from .config import CACHE, DATA

PATH = DATA / "warehouse.db"
LIMIT = 500
_lock = threading.Lock()

DDL = """
CREATE TABLE dim_dpr (cid TEXT PRIMARY KEY, name TEXT, consultant TEXT, length_km REAL, synthetic INTEGER, documents INTEGER, pages INTEGER, checks INTEGER);
CREATE TABLE dim_rule (rule_id TEXT PRIMARY KEY, title TEXT, area TEXT, code TEXT, clause TEXT);
CREATE TABLE fact_finding (obs_id TEXT PRIMARY KEY, cid TEXT REFERENCES dim_dpr, rule_id TEXT REFERENCES dim_rule, severity TEXT, severity_final TEXT, status TEXT,
                           ch_from REAL, ch_to REAL, confidence REAL, title TEXT);
CREATE TABLE fact_check (cid TEXT REFERENCES dim_dpr, rule_id TEXT REFERENCES dim_rule, checks INTEGER, passed INTEGER, findings INTEGER, PRIMARY KEY (cid, rule_id));
CREATE TABLE fact_boq_item (cid TEXT REFERENCES dim_dpr, bill TEXT, code TEXT, description TEXT, unit TEXT, qty REAL, rate REAL, amount REAL);
CREATE TABLE fact_decision (id INTEGER PRIMARY KEY, ts TEXT, obs_id TEXT, action TEXT, officer TEXT);
CREATE INDEX f_cid ON fact_finding(cid); CREATE INDEX f_rule ON fact_finding(rule_id); CREATE INDEX b_cid ON fact_boq_item(cid);
"""

QUERIES = [
    {"key": "recurring", "title": "Most common findings across all DPRs", "params": [{"name": "severity", "label": "Severity", "options": ["Any", "Critical", "Major", "Minor", "Advisory"], "default": "Any"}],
     "chart": "bar",
     "sql": """SELECT r.title AS finding, COUNT(*) AS findings, COUNT(DISTINCT f.cid) AS dprs
FROM fact_finding f JOIN dim_rule r USING (rule_id)
WHERE (:severity = 'Any' OR f.severity_final = :severity)
GROUP BY r.rule_id ORDER BY findings DESC LIMIT 15"""},
    {"key": "density", "title": "Findings per 100 km, by DPR", "params": [], "chart": "bar",
     "sql": """SELECT d.cid AS dpr, ROUND(COUNT(f.obs_id) * 100.0 / d.length_km, 1) AS per_100_km, COUNT(f.obs_id) AS findings, d.length_km
FROM dim_dpr d LEFT JOIN fact_finding f USING (cid)
WHERE d.length_km > 0 GROUP BY d.cid ORDER BY per_100_km DESC"""},
    {"key": "pass_rate", "title": "Rules that fail most often", "params": [{"name": "min_checks", "label": "At least this many items checked", "options": ["1", "10", "50"], "default": "10"}], "chart": "bar",
     "sql": """SELECT r.title AS rule, SUM(c.checks) AS checked, ROUND(100.0 * (SUM(c.checks) - SUM(c.passed)) / SUM(c.checks), 2) AS fail_pct
FROM fact_check c JOIN dim_rule r USING (rule_id)
GROUP BY r.rule_id HAVING SUM(c.checks) >= CAST(:min_checks AS INTEGER) AND SUM(c.passed) < SUM(c.checks)
ORDER BY fail_pct DESC LIMIT 15"""},
    {"key": "cost_km", "title": "BOQ cost per km, by DPR", "params": [], "chart": "bar",
     "sql": """SELECT d.cid AS dpr, ROUND(SUM(b.amount) / 1e7 / d.length_km, 2) AS crore_per_km, ROUND(SUM(b.amount) / 1e7, 0) AS crore
FROM fact_boq_item b JOIN dim_dpr d USING (cid) WHERE d.length_km > 0 GROUP BY d.cid ORDER BY crore_per_km DESC"""},
    {"key": "rates", "title": "Same BOQ item, different rates", "params": [], "chart": None,
     "sql": """SELECT description, unit, COUNT(DISTINCT cid) AS dprs, MIN(rate) AS lowest, MAX(rate) AS highest, ROUND(MAX(rate) / MIN(rate), 1) AS times
FROM fact_boq_item WHERE rate > 0 GROUP BY description, unit HAVING dprs > 2 AND times > 1.2 ORDER BY times DESC LIMIT 15"""},
    {"key": "areas", "title": "Findings by area and severity", "params": [], "chart": None,
     "sql": """SELECT r.area, SUM(f.severity_final = 'Critical') AS critical, SUM(f.severity_final = 'Major') AS major, SUM(f.severity_final = 'Minor') AS minor,
  SUM(f.severity_final = 'Advisory') AS advisory, COUNT(*) AS total
FROM fact_finding f JOIN dim_rule r USING (rule_id) GROUP BY r.area ORDER BY total DESC"""},
    {"key": "officer", "title": "Officer decisions so far", "params": [], "chart": "bar",
     "sql": """SELECT f.status AS decision, COUNT(*) AS findings FROM fact_finding f GROUP BY f.status ORDER BY findings DESC"""},
]


def _sources() -> list[Path]:
    return sorted(p for p in CACHE.glob("review_*.json") if re.fullmatch(r"review_[a-z0-9]+\.json", p.name))     # revisions (…-r1) stay out


def stale() -> bool:
    if not PATH.exists():
        return True
    t = PATH.stat().st_mtime
    from .config import DB_PATH
    return any(p.stat().st_mtime > t for p in _sources()) or (DB_PATH.exists() and DB_PATH.stat().st_mtime > t)


def build(rows: list[tuple[str, dict]] | None = None, reviews: dict | None = None, audit: list[dict] | None = None, path: Path = PATH) -> dict:
    """rows: (cid, review). By default every cached review of a corridor, with the officer decisions."""
    from . import consultants, db
    if rows is None:
        rows = [(p.stem[len("review_"):], json.loads(p.read_text("utf-8"))) for p in _sources()]
    reviews = db.get_reviews() if reviews is None else reviews
    audit = db.audit(100000) if audit is None else audit
    tmp = path.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    c = sqlite3.connect(tmp)
    c.executescript(DDL)
    rules = {}
    n = {"dprs": 0, "findings": 0, "boq": 0}
    for cid, r in rows:
        ex = r["extracted"]
        km = (((ex.get("dpr_main") or {}).get("key_features") or {}).get("road_length") or {}).get("value")
        if not km:
            km = ((ex.get("schedule_a") or {}).get("length_km") or {}).get("value")
        s = r["summary"]
        c.execute("INSERT INTO dim_dpr VALUES (?,?,?,?,?,?,?,?)", (cid, r["package"]["name"], consultants.consultant_of(r, cid), km, int(bool(r["package"].get("synthetic"))),
                                                               s.get("documents"), s.get("pages"), s.get("checks")))
        for x in r["rules"]:
            rules[x["id"]] = (x["id"], x["title"], x["area_label"], x["clause"].get("code"), x["clause"].get("clause"))
            c.execute("INSERT OR REPLACE INTO fact_check VALUES (?,?,?,?,?)", (cid, x["id"], x["checks"], x["passed"], x["observations"]))
        for o in r["observations"]:
            rv = reviews.get(o["id"]) or {}
            c.execute("INSERT OR REPLACE INTO fact_finding VALUES (?,?,?,?,?,?,?,?,?,?)", (o["id"], cid, o["rule_id"], o["severity"], rv.get("severity") or o["severity"],
                                                                                         rv.get("status") or o["status"], o["ch_from"], o["ch_to"], o.get("confidence"), o["title"]))
            n["findings"] += 1
        for b in (ex.get("cost_estimate") or {}).get("boq") or []:
            for it in b.get("items") or []:
                c.execute("INSERT INTO fact_boq_item VALUES (?,?,?,?,?,?,?,?)", (cid, b["sheet"], it.get("code"), it.get("desc"), it.get("unit_std") or it.get("unit"), it.get("qty"), it.get("rate"), it.get("amount")))
                n["boq"] += 1
        n["dprs"] += 1
    c.executemany("INSERT INTO dim_rule VALUES (?,?,?,?,?)", rules.values())
    c.executemany("INSERT INTO fact_decision VALUES (?,?,?,?,?)", [(a["id"], time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(a["ts"])), a["obs_id"], a["action"], a["officer"]) for a in audit if a.get("obs_id")])
    c.commit()
    c.close()
    tmp.replace(path)
    return {**n, "rules": len(rules), "built": time.time()}


def ensure():
    with _lock:
        if stale():
            build()


def tables(path: Path = PATH) -> list[dict]:
    with _ro(path) as c:
        out = []
        for (name,) in c.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
            cols = [{"name": r[1], "type": r[2]} for r in c.execute(f"PRAGMA table_info({name})")]
            out.append({"name": name, "columns": cols, "rows": c.execute(f"SELECT COUNT(*) FROM {name}").fetchone()[0]})
        return out


class QueryError(ValueError):
    pass


def _ro(path: Path):
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


ALLOWED = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION, getattr(sqlite3, "SQLITE_RECURSIVE", 33)}


def run(sql: str, params: dict | None = None, path: Path = PATH, seconds: float = 2.0) -> dict:
    sql = sql.strip().rstrip(";")
    if not re.match(r"(?is)^\s*(select|with)\b", sql) or ";" in sql:
        raise QueryError("Only one SELECT statement is allowed.")
    c = _ro(path)
    c.set_authorizer(lambda op, *a: sqlite3.SQLITE_OK if op in ALLOWED else sqlite3.SQLITE_DENY)
    end = time.time() + seconds
    c.set_progress_handler(lambda: int(time.time() > end), 10000)
    try:
        cur = c.execute(sql, params or {})
        cols = [d[0] for d in cur.description or []]
        rows = cur.fetchmany(LIMIT + 1)
    except sqlite3.Error as e:
        msg = str(e)
        raise QueryError("The query took too long." if "interrupt" in msg else "Only reading is allowed." if "not authorized" in msg else msg)
    finally:
        c.close()
    return {"columns": cols, "rows": [list(r) for r in rows[:LIMIT]], "more": len(rows) > LIMIT}
