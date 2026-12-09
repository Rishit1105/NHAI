from app import extract_eval as E


def test_every_field_has_a_true_value_and_reads_back():
    e = E.evaluate(["nh275"])
    assert e["fields"] >= 25 and e["accuracy"] == 1.0


def test_a_misread_is_counted(monkeypatch):
    from app.twin import model
    real = model._review_cache

    def fake(cid):
        r = real(cid)
        ex = {**r["extracted"], "schedule_b": {**r["extracted"]["schedule_b"], "vup": []}}
        return {**r, "extracted": ex}
    monkeypatch.setattr(model, "_review_cache", fake)
    e = E.evaluate(["nh275"])
    assert e["accuracy"] < 1 and any(w["field"] == "VUPs" for w in e["wrong"])


def test_precision_interval():
    p = E.precision([{"area": "cost", "accepted": True}] * 8 + [{"area": "cost", "accepted": False}] * 2)
    assert p["all"]["precision"] == 0.8 and p["all"]["low"] < 0.8 < p["all"]["high"] and p["cost"]["decided"] == 10
    assert E.precision([])["all"]["decided"] == 0
