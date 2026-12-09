from app.extract.reports import seismic_statements
from app.rules.engine import RULES, Ctx

R = next(r for r in RULES if r.id == "TEC-13")
BR = {"schedule_b": {"new_minor_bridges": [{"ch": 1000}], "new_major_bridges": []}}


def run(st):
    ctx = Ctx({**BR, "seismic": {"statements": st}})
    R.fn(ctx, R)
    return ctx.obs


def st(zone, z=None, page=1):
    return {"zone": zone, "z": z, "ev": {"doc": "dpr_main", "doc_title": "Main report", "file": "a.pdf", "page": page, "row_text": "x"}}


def test_reading_statements():
    s = seismic_statements(["The project lies in Seismic Zone III; zone factor Z = 0.16 is adopted.", "seismic zone-4 per the map"], "dpr_main", "T", "a.pdf")
    assert [(x["zone"], x["z"]) for x in s] == [("III", 0.16), ("IV", None)]


def test_rule_cases():
    assert [o["severity"] for o in run([])] == ["Advisory"]
    assert run([st("III", 0.16), st("III", None, 4)]) == []
    o = run([st("III", 0.16), st("IV", 0.24, 7)])
    assert [x["severity"] for x in o] == ["Major"] and "III and IV" in o[0]["title"]
    o = run([st("IV", 0.16)])
    assert o[0]["expected"] == 0.24
    ctx = Ctx({"schedule_b": {}, "seismic": {"statements": []}})
    R.fn(ctx, R)
    assert ctx.obs == []                                      # no bridges, nothing to say
