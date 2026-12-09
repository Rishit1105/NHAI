import pytest

from app import warehouse as W


def review(cid, n=3, sev="Major", km=10.0):
    return {"package": {"name": cid, "synthetic": True, "documents": []}, "summary": {"documents": 1, "pages": 2, "checks": 100},
            "extracted": {"dpr_main": {"key_features": {"road_length": {"value": km}}}, "cost_estimate": {"boq": [{"sheet": "Bill-1", "items": [{"code": "1.01", "desc": "Item", "unit": "cum", "qty": 2, "rate": 100 if cid == "a" else 150, "amount": 200}]}]}},
            "rules": [{"id": "R1", "title": "Rule one", "area_label": "Tech", "clause": {"code": "IRC", "clause": "1"}, "checks": 10, "passed": 10 - n, "observations": n}],
            "observations": [{"id": f"{cid}{i}", "rule_id": "R1", "severity": sev, "status": "pending_review", "ch_from": None, "ch_to": None, "confidence": 1, "title": "t"} for i in range(n)]}


@pytest.fixture
def wh(tmp_path):
    p = tmp_path / "w.db"
    W.build([("a", review("a")), ("b", review("b", 1, "Critical", 20)), ("c", review("c"))], {"a0": {"status": "rejected", "severity": None}}, [], p)
    return p


def test_loads(wh):
    t = {x["name"]: x["rows"] for x in W.tables(wh)}
    assert t["dim_dpr"] == 3 and t["fact_finding"] == 7 and t["fact_boq_item"] == 3 and t["dim_rule"] == 1


@pytest.mark.parametrize("q", W.QUERIES, ids=lambda q: q["key"])
def test_saved_queries_run(wh, q):
    r = W.run(q["sql"], {p["name"]: p["default"] for p in q["params"]}, wh)
    assert r["columns"]


def test_answers(wh):
    q = {x["key"]: x for x in W.QUERIES}
    assert W.run(q["density"]["sql"], {}, wh)["rows"][0][:2] == ["a", 30.0]
    assert W.run(q["recurring"]["sql"], {"severity": "Critical"}, wh)["rows"] == [["Rule one", 1, 1]]
    assert W.run(q["officer"]["sql"], {}, wh)["rows"] == [["pending_review", 6], ["rejected", 1]]
    assert W.run(q["rates"]["sql"], {}, wh)["rows"][0][-1] == 1.5


@pytest.mark.parametrize("sql", ["DELETE FROM dim_dpr", "SELECT 1; DROP TABLE dim_dpr", "UPDATE dim_dpr SET name='x'", "ATTACH DATABASE 'x.db' AS x",
                                 "PRAGMA table_info(dim_dpr)", "WITH x AS (SELECT 1) DELETE FROM dim_dpr", "INSERT INTO dim_dpr(cid) VALUES ('z')"])
def test_read_only(wh, sql):
    with pytest.raises(W.QueryError):
        W.run(sql, {}, wh)
    assert W.run("SELECT COUNT(*) FROM dim_dpr", {}, wh)["rows"] == [[3]]


def test_time_limit(wh):
    with pytest.raises(W.QueryError, match="too long"):
        W.run("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT COUNT(*) FROM n", {}, wh, seconds=0.2)


def test_row_limit(wh):
    r = W.run("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 900) SELECT i FROM n", {}, wh)
    assert len(r["rows"]) == W.LIMIT and r["more"]


def test_power_bi(wh):
    import csv
    import io
    import zipfile
    z = zipfile.ZipFile(io.BytesIO(W.power_bi(wh)))
    names = set(z.namelist())
    assert {"dim_dpr.csv", "fact_finding.csv", "PRAMAAN.pq", "README.md"} <= names
    rows = list(csv.reader(io.StringIO(z.read("fact_finding.csv").decode("utf-8-sig"))))
    assert rows[0][0] == "obs_id" and len(rows) == 1 + 7
    pq = z.read("PRAMAAN.pq").decode()
    assert pq.count("// ---- query:") == len(W.tables(wh)) and 'Int64.Type' in pq and '"length_km", type number' in pq
    assert "fact_finding[rule_id]" in z.read("README.md").decode()


def test_dashboard(wh):
    d = W.dashboard(wh)
    assert d["kpi"]["dprs"] == 3 and d["kpi"]["findings"] == 7 and d["kpi"]["km"] == 40
    a = next(r for r in d["by_dpr"] if r["cid"] == "a")
    assert a["Major"] == 3 and a["per_100_km"] == 30.0 and a["crore_per_km"] == 0.0
    assert d["rules"][0]["findings"] == 7 and sum(r["n"] for r in d["areas"]) == 7
