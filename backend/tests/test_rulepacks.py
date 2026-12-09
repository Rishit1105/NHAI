import pytest

from app import db
from app.rules import packs as P
from app.rules.engine import RULES, run_rules
from app.twin.model import _review_cache


@pytest.fixture
def ex():
    return _review_cache("nh275")["extracted"]


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(P, "DIR", tmp_path / "packs")
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init()


def test_default_yaml_round_trips():
    d = P.parse(P.default_yaml())
    assert d["name"] == "default" and set(d["rules"]) == {r.id for r in RULES}
    assert d["params"]["boq.group_after"] == 5 and "Thermoplastic marking" in d["params"]["boq.rates"]


def test_default_pack_changes_nothing(ex):
    a, b = run_rules(ex), run_rules(ex, pack=P.default())
    assert [o["id"] for o in a["observations"]] == [o["id"] for o in b["observations"]]


def test_disable_and_severity(ex):
    base = run_rules(ex, pack=P.default())["observations"]
    rid = next(o["rule_id"] for o in base if o["severity"] != "Advisory")
    other = next(o["rule_id"] for o in base if o["rule_id"] != rid)
    got = run_rules(ex, pack={"name": "t", "rules": {rid: {"severity": "Advisory"}, other: {"enabled": False}}})
    assert not [o for o in got["observations"] if o["rule_id"] == other]
    mine = [o for o in got["observations"] if o["rule_id"] == rid]
    assert mine and all(o["severity"] == "Advisory" for o in mine) and any("rule pack" in t for o in mine for t in o["tags"])
    st = {r["id"]: r for r in got["rules"]}
    assert st[other]["enabled"] is False and st[other]["checks"] == 0 and st[rid]["severity_set"] == "Advisory"


def test_params_reach_the_rules(ex):
    base = run_rules(ex, pack=P.default())["observations"]
    n = sum(o["rule_id"] == "CST-08" for o in base)
    wide = run_rules(ex, pack={"name": "t", "params": {"boq.rates": {k: [0, 10_000_000] for k in P.rate_items()}}})["observations"]
    assert n > 0 and sum(o["rule_id"] == "CST-08" for o in wide) == 0
    loose = run_rules(ex, pack={"name": "t", "params": {"drawings.chainage_tolerance_m": 500}})["observations"]
    assert sum(o["rule_id"] == "DRG-02" for o in loose) < sum(o["rule_id"] == "DRG-02" for o in base) or not any(o["rule_id"] == "DRG-02" for o in base)


@pytest.mark.parametrize("text, part", [
    ("name: x\nrules: {NOPE-1: {enabled: false}}", "no rule has this id"),
    ("name: x\nrules: {CST-08: {severity: Severe}}", "one of Critical"),
    ("name: x\nrules: {CST-08: {threshold: 3}}", "only enabled and severity"),
    ("name: x\nparams: {boq.group_after: 0}", "from 1 to 100"),
    ("name: x\nparams: {boq.group_after: 2.5}", "whole number"),
    ("name: x\nparams: {boq.cost_per_sqm: [9000, 100]}", "low below high"),
    ("name: x\nparams: {irc.min_radius: 3}", "not a setting"),
    ("name: x\nparams: {boq.rates: {Gold: [1, 2]}}", "no BOQ item"),
    ("name: Bad Name", "lower-case"),
    ("name: x\n  rules: [", "line"),
])
def test_validation(text, part):
    with pytest.raises(P.PackError) as e:
        P.parse(text)
    assert any(part in m for m in e.value.errors), e.value.errors


def test_save_activate_changes_engine_version(store):
    from app.twin.model import engine_version
    v0 = engine_version()
    P.save("name: strict\nrules: {CST-08: {severity: Major}}\n")
    assert P.names() == ["default", "strict"]
    P.activate("strict")
    assert P.active_name() == "strict" and engine_version() != v0
    P.activate("default")
    assert engine_version() == v0
    with pytest.raises(P.PackError):
        P.save("name: default\n")
