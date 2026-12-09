import tempfile
from collections import Counter
from pathlib import Path

import pytest

from app import layout_model as L


def test_gold_covers_every_role():
    with tempfile.TemporaryDirectory() as t:
        g = L.gold("nh44", Path(t))
    c = Counter(r["label"] for r in g)
    assert set(c) == set(L.CLASSES) and all(r["file"] for r in g)


@pytest.mark.skipif(not L.MODEL.exists(), reason="layout model not trained")
def test_predicts_dimensions_on_a_sheet():
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    rep = c.get("/api/accuracy/layout").json()
    assert rep["accuracy"] > rep["baseline_accuracy"] and "unseen_layout" in rep
    r = c.get("/api/drawings/layout", params={"cid": "nh44", "file": "TCS Drawings (NH-44) SYNTHETIC.pdf", "page": 1}).json()
    labs = Counter(x["label"] for x in r["lines"])
    assert labs["dimension"] >= 3 and labs["title"] == 1
