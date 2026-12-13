import pytest
from fastapi.testclient import TestClient

from app import compliance, db
from app.main import app


@pytest.fixture()
def tmpdb(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init()
    compliance.init()


OBS = [{"id": "A", "rule_id": "R1", "title": "t", "severity": "Major", "ch_from": 1200, "ch_to": None, "action": "fix"},
       {"id": "B", "rule_id": "R2", "title": "u", "severity": "Minor", "ch_from": None, "ch_to": None, "action": "fix"}]


def test_only_accepted_findings_enter(tmpdb):
    db.set_review("A", "accepted", "o")
    db.set_review("B", "rejected", "o")
    b = compliance.board(OBS, db.get_reviews())
    assert [i["id"] for i in b["items"]] == ["A"] and b["items"][0]["stage"] == "raised"


def test_moves_follow_the_loop_and_are_audited(tmpdb):
    db.set_review("A", "accepted", "o")
    compliance.move("A", "sent", "o")
    with pytest.raises(ValueError):
        compliance.move("A", "closed", "o")
    compliance.move("A", "replied", "c", reply="revised")
    r = compliance.move("A", "reopened", "o", note="not enough")
    assert r["rounds"] == 1
    assert db.verify()["ok"]
    assert any(a["action"] == "compliance:reopened" for a in db.audit(obs_id="A"))


def test_reply_sheet_round_trip(tmpdb):
    db.set_review("A", "accepted", "o")
    compliance.move("A", "sent", "o")
    b = compliance.board(OBS, db.get_reviews())
    data = compliance.sheet(b, "nh66", True)
    from openpyxl import load_workbook
    import io
    wb = load_workbook(io.BytesIO(data))
    ws = wb.active
    ws.cell(row=4, column=6).value = "Radius revised to 400 m"
    buf = io.BytesIO(); wb.save(buf)
    rows = compliance.read_sheet(buf.getvalue())
    assert rows == [{"id": "A", "reply": "Radius revised to 400 m", "ref": ""}]


def test_api_refuses_unaccepted(tmpdb):
    c = TestClient(app)
    assert c.post("/api/compliance/ZZZ", json={"stage": "sent"}).status_code == 400


def test_traffic_lanes_rule():
    from app.rules.engine import RULES, Ctx
    r = next(x for x in RULES if x.id == "TRF-01")
    ev = {"doc": "dpr_main", "doc_title": "d", "file": "d.pdf", "page": 1, "boxes": []}
    def run(pcu, width):
        ctx = Ctx({"dpr_main": {"lane_config": {"pcu": pcu, "ev": ev}}, "schedule_b": {"paved_width_open": {"value": width, "ev": ev}}})
        r.fn(ctx, r)
        return ctx.obs
    assert run(30000, 2 * (2 * 3.5 + 1.5 + 0.5)) == []          # 4 lanes, within 40,000
    over = run(52000, 2 * (2 * 3.5 + 1.5 + 0.5))
    assert len(over) == 1 and over[0]["severity"] == "Major" and "more than four lanes" in over[0]["observation"]
    assert run(15000, 2 * (1 * 3.5 + 1.5 + 0.5)) == []           # 2 lanes with paved shoulders, within 17,250 (IRC:64 Cl. 10.3)
    assert len(run(19000, 2 * (1 * 3.5 + 1.5 + 0.5))) == 1
    few = run(6000, 2 * (3 * 3.5 + 1.5 + 0.5))                 # 6 lanes for traffic 4 would carry
    assert len(few) == 1 and few[0]["severity"] == "Advisory"


def test_proofcheck_triage():
    from app.proofcheck import triage
    out = triage([
        {"id": "a", "kind": "major_bridge", "spans": [[3, 45.0]], "ch": 100},
        {"id": "b", "kind": "minor_bridge", "spans": [[2, 15.0]], "ch": 200},
        {"id": "c", "kind": "vup", "spans": [[1, 20.0]], "ch": 300},
        {"id": "d", "kind": "box_culvert", "spans": [[1, 3.0]], "ch": 400},
        {"id": "e", "kind": "flyover", "spans": [], "ch": 500},
    ])
    st = {r["id"]: r["status"] for r in out["structures"]}
    assert st == {"a": "in_scope", "b": "check_discharge", "c": "out_of_scope", "e": "unknown"}
    assert out["count"]["in_scope"] == 1 and out["structures"][0]["id"] == "a"


def test_tor_checklist_on_synthetic():
    from fastapi.testclient import TestClient
    from app.main import app
    t = TestClient(app).get("/api/tor?cid=nh66").json()
    st = {i["key"]: i for i in t["items"]}
    assert st["main"]["status"] == "document" and st["sch_b"]["status"] == "document"
    assert st["safety"]["status"] == "missing"            # no synthetic package carries a road safety audit
    assert t["met"] == t["count"]["document"] + t["count"]["section"] and t["of"] == len(t["items"])
    assert all("path" not in w for i in t["items"] for w in i["where"])


def test_penalty_bands():
    from app.penalty import compare
    def ex(civil, util, pcu):
        return {"cost_estimate": {"totals": {"c": {"label": "Total Civil Cost", "amount": civil}, "u": {"label": "Utility Shifting Excl GST", "amount": util}}},
                "dpr_main": {"lane_config": {"pcu": pcu}}}
    out = compare(ex(100.0, 10.0, 40000), ex(115.0, 10.5, 41000))
    st = {r["key"]: r["status"] for r in out["rows"]}
    assert st == {"land": "not_stated", "utility": "within", "civil": "beyond", "traffic": "within"}
    assert out["beyond"] == 1
    one = compare(ex(100.0, 10.0, 40000), None)
    assert {r["key"]: r["status"] for r in one["rows"]}["civil"] == "one_version"


def test_clearance_register():
    from app.clearance import register
    ev = {"doc": "schedule_a", "page": 1}
    ex = {"schedule_a": {"land_use": [{"from": 0, "to": 900, "text": "1 0+000 0+900 900 Reserved Forest", "ev": ev},
                                      {"from": 900, "to": 2000, "text": "2 0+900 2+000 1100 Agriculture", "ev": ev}],
                         "culverts": [{"ch": 1500, "kind": "Pipe", "syphon": True, "ev": ev}],
                         "structure_totals": {"canal_syphon": {"value": 2}, "rob": {"value": 0}}},
          "dpr_main": {"cost_totals": {"f": {"label": "Cost of Forest Clearance and Compensatory Afforestation", "amount": 5e7}}}}
    out = register(ex, [], [])
    st = {r["key"]: r for r in out["rows"]}
    assert st["forest"]["status"] == "addressed" and st["forest"]["length_m"] == 900
    assert st["irrigation"]["status"] == "unaddressed" and "give 2" in st["irrigation"]["note"]
    assert st["railway"]["status"] == "none" and out["extent"] == {"from": 0, "to": 2000}
    assert out["unaddressed"] == 1


def test_chainage_equation():
    from app.chaineq import build, to_design
    ex = {"schedule_a": {"length_km": {"value": 20.0, "from": 10000.0, "to": 30000.0},
                         "minor_bridges": [{"ch": 12000.0}, {"ch": 26000.0}], "culverts": [{"ch": 17000.0}]},
          "schedule_b": {"extent": {"from": 8000.0, "to": 27500.0},
                         "realignments": [{"ex_from": 15000.0, "ex_to": 19000.0, "from": 13000.0, "to": 16500.0}],
                         "recon_bridges": [{"ch": 10020.0}, {"ch": 23490.0}], "recon_culverts": [{"ch": 12010.0}]}}
    o = build(ex)
    assert [p["offset"] for p in o["anchors"]] == [-2000.0, -2000.0, -2500.0, -2500.0]
    assert to_design(25000.0, o["anchors"]) == 22500.0
    assert o["stretches"][1]["kind"] == "realignment" and o["stretches"][1]["change_m"] == -500
    r = o["reconcile"]
    assert r["on_realigned"] == 1 and r["checked"] == 2 and r["matched_same"] == 2
    assert r["matched_raw_same"] == 0      # by raw chainage the first bridge lands on a culvert, the second on nothing


def test_structure_card_on_synthetic():
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    ix = c.get("/api/structures?cid=nh66").json()["structures"]
    assert ix and all("docs" in s for s in ix)
    multi = next(s for s in ix if "GAD" in s["docs"])
    card = c.get(f"/api/structures/{multi['id']}?cid=nh66").json()
    assert {"Schedule B", "GAD"} <= set(card["docs"]) and card["fields"]
    assert any(len(f["values"]) >= 2 for f in card["fields"])
    assert c.get("/api/structures/nope?cid=nh66").status_code == 404
    # every finding on the card is local, not corridor-wide
    assert all(f["id"] for f in card["findings"])


def test_codecheck_overlay():
    from app.codecheck import build, _ssd_from_k
    assert round(_ssd_from_k(73.6)) == 180 and round(_ssd_from_k(38.4)) == 130      # the SSDs behind the SP:23 K-values
    cr = {"hcr": [{"radius": 200.0, "speed": 80.0, "e": 7.0, "start": 0.0, "end": 150.0}, {"radius": 900.0, "speed": 100.0, "e": 5.0, "start": 400.0, "end": 600.0},
                    {"radius": 300.0, "speed": 80.0, "e": 7.0, "start": 1000.0, "end": 1100.0}, {"radius": 300.0, "speed": 80.0, "e": 7.0, "start": 2000.0, "end": 2100.0}],
          "vcr": [{"pvi": 0.0, "g_in": None, "g_out": 0.036}, {"pvi": 500.0, "g_in": 0.036, "g_out": -0.02, "K": 30.0, "speed": 80.0}, {"pvi": 900.0, "g_in": -0.02, "g_out": 0.0}]}
    st = [{"id": "vup-1", "kind": "vup", "ch": 700.0, "spans": [[1, 20.0]], "clearance": 5.0}]
    o = build({"curve_report": cr, "schedule_b": {"deficiencies": [{"from": 1900.0, "to": 2200.0}]}}, st)
    by = {(i["kind"], i["from"]): i["status"] for i in o["items"]}
    assert by[("radius", 0.0)] == "fail" and by[("radius", 400.0)] == "pass"
    assert by[("radius", 1000.0)] == "fail" and by[("radius", 2000.0)] == "near"     # 300 m: undeclared fails, declared is allowed
    assert by[("grade", 0.0)] == "fail" and by[("grade", 500.0)] == "pass"
    crest = next(i for i in o["items"] if i["kind"] == "crest")
    assert crest["status"] == "fail" and crest["at"] == 500.0 and crest["ssd"] == 130
    assert next(i for i in o["items"] if i["kind"] == "envelope")["status"] == "fail"     # 5.0 m under a VUP that needs 5.5 m
