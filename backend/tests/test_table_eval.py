from app import table_eval


def test_scoring():
    s = table_eval.score([["1", "0+000", "A"], ["2", "1+000", "B"]], [["1", "0+000", "A"], ["2", "1+000", "X"], ["junk"]])
    assert s["correct"] == 5 and s["cells"] == 6 and s["rows_exact"] == 1


def test_readers_on_one_corridor():
    r = table_eval.evaluate(["nh275"])["readers"]
    assert r["pramaan"]["accuracy"] >= 0.99 and r["pramaan"]["cells"] > 300
    assert r["pymupdf"]["accuracy"] < r["pramaan"]["accuracy"]
