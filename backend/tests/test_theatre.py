"""The live review theatre is fed by the pipeline's own progress events."""
from app.pipeline import run_review
from app.twin.model import package_folder


def test_pipeline_emits_rich_events_and_keeps_old_callbacks():
    ev = []
    r = run_review(package_folder("nh66"), progress=lambda st, fr, msg, **d: ev.append((st, d)), cid="nh66", name="t")
    stages = {s for s, _ in ev}
    assert {"classify", "extract", "validate", "observe", "write"} <= stages
    rules = [d for s, d in ev if s == "validate" and d.get("rule")]
    assert len(rules) == len(r["rules"]) and all("checks" in d for d in rules)
    found = [d for s, d in ev if s == "observe" and d.get("id")]
    assert len(found) == len(r["observations"])
    assert [d["severity"] for d in found][0] == min((o["severity"] for o in r["observations"]), key=["Critical", "Major", "Minor", "Advisory"].index)
    write = next(d for s, d in ev if s == "write")
    assert write["issues"] == len(r["groups"])
    old = []
    run_review(package_folder("nh66"), progress=lambda st, fr, msg: old.append(st), cid="nh66", name="t")
    assert "validate" in old
