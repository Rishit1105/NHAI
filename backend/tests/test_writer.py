"""The writer may word a finding. It must never change what the finding says."""
import json
import re

import pytest
from fastapi.testclient import TestClient

from app import db, localllm
from app.main import app
from app.twin.model import _review_cache
from app.writer import compose as W
from app.writer.verify import claims, verify, verify_action

client = TestClient(app)
CIDS = ("nh275", "ne4", "ne1", "ne3", "ne2", "nh48", "nh44", "nh66", "nh16")

PAVE = {"id": "T-1", "title": "BC thinner than Schedule B", "rule_id": "TEC-10", "severity": "Critical",
        "observation": "DPR Table 6-6 proposes 40 mm BC for the main carriageway, whereas Schedule B Cl. 5.3.1 fixes a minimum of 50 mm, at 12+500.",
        "action": "Revise the pavement composition to ≥ 50 mm BC.", "extracted": 40.0, "expected": "≥ 50 mm", "ch_from": 12500.0, "ch_to": None,
        "requirement": {"code": "IRC:SP:84-2019", "clause": "Cl. 5.4.1", "title": "Pavement", "text": ""},
        "evidence": [{"doc_title": "Draft DPR", "page": 7, "sheet": "Bill-3", "cell": "C9, D9", "table": "Table 6-6"}]}
CURVE = {**PAVE, "title": "Radius below desirable", "extracted": 350.0, "expected": "≥ 400 m", "action": "Increase the radius to ≥ 400 m.",
         "observation": "Element 73 has R = 350 m: above the 250 m absolute minimum but below the 400 m desirable minimum."}
COST = {**PAVE, "title": "Centages differ", "extracted": "₹244.89 Cr", "expected": "₹245.14 Cr", "action": "Use one revision.",
        "observation": "The DPR states ₹244.89 Cr and the workbook ₹245.14 Cr, a difference of ₹0.25 Cr."}


@pytest.fixture
def temp_db(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init()


@pytest.mark.parametrize("text", [
    "DPR Table 6-6 proposes 40 mm BC for the main carriageway against a minimum of 50 mm.",
    "The BC of 0.04 m does not meet Schedule B Cl. 5.3.1.",            # same length, other unit
    "BC is 4 cm at 12+500, against IRC:SP:84-2019.",
    "BC is 40 mm, see page 7, cell C9; IRC:SP:84 is the requirement.",            # edition left off
])
def test_true_statements_pass(text):
    assert verify(text, PAVE)["ok"], verify(text, PAVE)["problems"]


@pytest.mark.parametrize("text", [
    "BC is 45 mm.", "BC is 40 cm.", "BC is 40 m.", "BC is 40 mm at 12+600.", "BC is 40 mm, see page 8.", "BC is 40 mm, see cell E9.",
    "It does not meet IRC:SP:87-2019.", "It does not meet IRC:SP:8.", "It does not meet Cl. 5.3.2.", "It does not meet Schedule C.", "See Table 6-7.",
    "BC is 40 mm, half the minimum.", "BC is short by ten.",
    "The minimum of 40 mm is proposed.",                               # figures swapped
    "BC of 40 mm exceeds the 50 mm of Schedule B.",                    # comparison turned round
    "BC of 40 mm complies.", "BC is 40 mm, which is acceptable.",
    "The facts do not state that BC is 40 mm.", "The Consultant found BC of 40 mm.",
    "BC is 40 mm near Surat.", "BC is 40 mm owing to negligence.",
])
def test_false_statements_fail(text):
    assert not verify(text, PAVE)["ok"]


def test_figures_keep_their_labels():
    assert not verify("R = 350 m is below the desirable minimum of 250 m but above the absolute minimum of 400 m.", CURVE)["ok"]
    assert verify("R = 350 m is above the 250 m absolute minimum but below the 400 m desirable minimum.", CURVE)["ok"]


def test_a_figure_is_not_passed_off_as_the_difference():
    assert not verify("The DPR and the workbook differ by ₹244.89 Cr.", COST)["ok"]
    assert verify("The DPR and the workbook differ by ₹0.25 Cr.", COST)["ok"]


def test_unit_must_be_the_findings_own():
    o = {**PAVE, "observation": "The gap is 40 m.", "expected": None}
    assert not verify("The gap is 40 mm.", o)["ok"]


def test_instruction_is_held_to_the_rules_own_action():
    assert verify_action("The Consultant shall revise the pavement composition to ≥ 50 mm BC.", PAVE)["ok"]
    assert not verify_action("The Consultant shall revise the pavement composition to ≥ 40 mm BC.", PAVE)["ok"]
    assert not verify_action("The Consultant shall amend Schedule B.", PAVE)["ok"]


def test_is_followed_by_a_number_is_not_an_indian_standard():
    assert [c["kind"] for c in claims("The width is 20 m.")] == ["figure"]
    assert claims("IS 456 applies.")[0]["kind"] == "code"


def test_every_real_finding_passes_its_own_check():
    for cid in CIDS:
        for o in _review_cache(cid)["observations"]:
            v = verify(W.template(o)["observation"], o)
            assert v["ok"], (cid, o["rule_id"], v["problems"])
            assert verify_action(W.template(o)["action"], o)["ok"]


def test_changed_digits_are_caught():
    tried = missed = 0
    for cid in ("nh16", "ne3"):
        for o in _review_cache(cid)["observations"]:
            t = o["observation"]
            for m in re.finditer(r"\d", t):
                tried += 1
                missed += verify(t[:m.start()] + str((int(m[0]) + 3) % 10) + t[m.end():], o)["ok"]
    # what slips through is one true figure of the finding standing in for another
    assert tried > 500 and missed / tried < 0.02


def _model(monkeypatch, *replies):
    left = list(replies)
    monkeypatch.setattr(localllm, "status", lambda: {"ready": True, "model": "m", "reason": None, "command": None})
    monkeypatch.setattr(localllm, "ask", lambda *a, **k: left.pop(0))
    return left


GOOD = json.dumps({"observation": "It is observed that DPR Table 6-6 proposes 40 mm BC, whereas Schedule B fixes a minimum of 50 mm.",
                   "action": "The Consultant shall revise the pavement composition to ≥ 50 mm BC."})
BAD = GOOD.replace("40 mm", "45 mm")


def test_good_draft_is_used_and_saved(temp_db, monkeypatch):
    _model(monkeypatch, GOOD)
    d = W.write(PAVE)
    assert d["source"] == "model" and d["checked"] and not d["problems"]
    assert W.draft(PAVE)["source"] == "model"


def test_bad_draft_is_tried_once_more_then_replaced(temp_db, monkeypatch):
    left = _model(monkeypatch, BAD, BAD, GOOD)
    d = W.write(PAVE)
    assert len(left) == 1
    assert d["source"] == "template" and d["observation"].startswith(PAVE["observation"])
    assert any("45" in p["text"] for p in d["problems"])


def test_good_observation_is_kept_with_the_rules_own_action(temp_db, monkeypatch):
    r = json.dumps({**json.loads(GOOD), "action": "The Consultant shall amend Schedule B to suit."})
    _model(monkeypatch, r, r)
    d = W.write(PAVE)
    assert d["parts"] == {"observation": "model", "action": "rule"} and PAVE["action"] in d["action"]


def test_draft_lapses_when_the_finding_changes(temp_db, monkeypatch):
    _model(monkeypatch, GOOD)
    W.write(PAVE)
    assert W.draft({**PAVE, "extracted": 41.0})["source"] == "template"


def test_nonsense_reply_falls_back(temp_db, monkeypatch):
    _model(monkeypatch, "not json", "{}")
    assert W.write(PAVE)["source"] == "template"


def test_text_never_goes_to_another_machine(temp_db, monkeypatch):
    monkeypatch.setenv("OLLAMA_URL", "http://ollama.example.com:11434")
    monkeypatch.setattr(localllm.http, "post", lambda *a, **k: pytest.fail("sent"))
    monkeypatch.setattr(localllm.http, "get", lambda *a, **k: pytest.fail("sent"))
    d = W.write(PAVE)
    assert not d["llm"]["ready"] and d["source"] == "template"
    assert not localllm.http.trust_env


def test_hosted_models_are_not_used(monkeypatch):
    class R:
        def raise_for_status(self): ...
        def json(self): return {"models": [{"name": "qwen2.5:7b", "remote_host": "https://ollama.com"}, {"name": "gpt-oss:120b-cloud"}]}
    monkeypatch.setattr(localllm.http, "get", lambda *a, **k: R())
    s = localllm.status()
    assert not s["ready"] and s["command"].startswith("ollama pull")


def test_endpoint():
    o = _review_cache("nh16")["observations"][0]
    r = client.get(f"/api/draft/{o['id']}")
    assert r.status_code == 200 and r.json()["observation"] and r.json()["action"]
    assert client.get("/api/draft/NOPE").status_code == 404
