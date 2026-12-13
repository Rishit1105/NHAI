import shutil
import sqlite3
import subprocess

import pytest

from app import warehouse


def test_script_loads_and_matches():
    warehouse.ensure()
    sql = warehouse.postgres_sql(schema=None)           # plain types run in SQLite as well, which checks syntax and rows
    c = sqlite3.connect(":memory:")
    c.executescript(sql.replace("NOT VALID", "").replace("ALTER TABLE", "-- ALTER TABLE").replace("CREATE INDEX ON", "-- CREATE INDEX ON"))
    src = sqlite3.connect(warehouse.PATH)
    for t in ("dim_dpr", "fact_finding", "fact_boq_item", "fact_check"):
        assert c.execute(f"SELECT COUNT(*) FROM {t}").fetchone() == src.execute(f"SELECT COUNT(*) FROM {t}").fetchone()


def test_quoting():
    assert warehouse._pg_lit("O'Neil") == "'O''Neil'" and warehouse._pg_lit(None) == "NULL" and warehouse._pg_lit(float("nan")) == "NULL"


@pytest.mark.skipif(not shutil.which("pg_ctl"), reason="PostgreSQL is not installed here")
def test_real_postgres(tmp_path):
    import os
    env = {**os.environ, "LC_ALL": "C"}
    d = tmp_path / "pg"
    subprocess.run(["initdb", "-D", d, "-U", "t", "-A", "trust"], check=True, capture_output=True, env=env)
    subprocess.run(["pg_ctl", "-D", d, "-o", "-p 54331 -k '' -c listen_addresses=127.0.0.1", "-l", d / "log", "-w", "start"], check=True, capture_output=True, env=env)
    try:
        f = tmp_path / "w.sql"
        warehouse.ensure()
        f.write_text(warehouse.postgres_sql())
        for _ in range(2):
            subprocess.run(["psql", "-q", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", "54331", "-U", "t", "-d", "postgres", "-f", f], check=True, capture_output=True, env=env)
        n = subprocess.run(["psql", "-h", "127.0.0.1", "-p", "54331", "-U", "t", "-d", "postgres", "-Atc", "select count(*) from pramaan.fact_finding"], check=True, capture_output=True, text=True, env=env).stdout
        assert int(n) == sqlite3.connect(warehouse.PATH).execute("SELECT COUNT(*) FROM fact_finding").fetchone()[0]
    finally:
        subprocess.run(["pg_ctl", "-D", d, "-m", "fast", "stop"], capture_output=True, env=env)
