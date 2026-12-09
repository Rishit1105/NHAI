from app import graph
from app.config import DOC_ROLES
from app.main import _reviewed
from app.rules.codes import CODES
from app.rules.engine import RULES


def test_graph_links_every_rule_to_its_clause_and_code():
    g = graph.build(RULES, CODES, _reviewed()[:2], DOC_ROLES)
    ids = {n["id"] for n in g["nodes"]}
    assert g["counts"]["rule"] == len(RULES) and g["counts"]["dpr"] == 2
    for r in RULES:
        assert any(e["from"] == f"rule:{r.id}" and e["to"] == f"clause:{r.clause}" for e in g["edges"])
    assert all(e["from"] in ids and e["to"] in ids for e in g["edges"])
    found = [e for e in g["edges"] if e["rel"] == "found in"]
    assert sum(e["weight"] for e in found) == sum(len(d["observations"]) for d in _reviewed()[:2])


def test_neighbours():
    g = graph.build(RULES, CODES, [], DOC_ROLES)
    n = graph.neighbours(g, "rule:TEC-10")
    assert "relies on" in n and "checks" in n
