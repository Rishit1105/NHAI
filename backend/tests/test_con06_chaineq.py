from app.rules import engine as E


def _ev(t):
    return {"doc": "x", "file": "x.pdf", "page": 1, "row_text": t}


def _ctx(b_ch, b_len):
    d = {"schedule_a": {"length_km": {"value": 20, "from": 10000, "to": 30000, "ev": _ev("A")},
                        "minor_bridges": [{"sr": 1, "ch": 15000, "spans": [(3, 10.0)], "total_span": 30.0, "ev": _ev("A mb")}]},
         "schedule_b": {"extent": {"from": 12000, "to": 32000, "ev": _ev("B")},
                        "recon_bridges": [{"sr": 1, "ch": b_ch, "spans": [(3, 10.0)], "total_length": b_len, "ev": _ev("Existing bridge")}]}}
    return E.Ctx(d)


def _run(ctx):
    rule = next(r for r in E.RULES if r.id == "CON-06")
    rule.fn(ctx, rule)
    return ctx


def test_matched_through_the_equation():
    c = _run(_ctx(17010, 30.0))          # existing 15+000 is design 17+000: same bridge, same spans
    assert c.checks["CON-06"] == 1 and not c.obs


def test_span_difference_found_after_conversion():
    c = _run(_ctx(17010, 36.0))
    assert len(c.obs) == 1 and "chainage equation" in c.obs[0]["observation"]
