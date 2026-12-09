import pytest

from app import batch
from app.twin import model


def test_parallel_matches_serial(tmp_path, monkeypatch):
    cids = ["nh44", "nh48"]
    before = {c: len(model._review_cache(c)["observations"]) for c in cids}
    res = batch.run(cids, workers=2)
    assert res["dprs"] == 2 and not res["errors"] and res["pages"] > 0
    assert {r["cid"]: r["findings"] for r in res["results"]} == before
    assert len({r["pid"] for r in res["results"]}) >= 1 and res["workers"] == 2


def test_one_bad_package_does_not_stop_the_rest():
    res = batch.run(["nh44", "nope"], workers=1)
    assert res["dprs"] == 1 and res["errors"][0]["cid"] == "nope"
