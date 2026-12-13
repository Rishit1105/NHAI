import pytest

from app import ocr_eval
from app.drawings import ocr


def test_score_pairs_lines_without_order():
    s = ocr_eval._score(["DECK LEVEL RL 151.448", "SPAN 1 x 20.0 m"], ["SPAN 1 x 20.0 m", "DECK LEVEL RL 151.44B"])
    assert s["char_errors"] == 1 and s["lines_exact"] == 1 and s["numbers_read"] == 1   # 151.448 misread as 151.44B is not counted
    assert ocr_eval._score(["ABC"], [])["char_errors"] == 3


@pytest.mark.skipif(not ocr.available(), reason="Tesseract not installed")
def test_one_sheet():
    s = ocr_eval.sheets("nh275")
    assert len(s) == 1 and len(s[0]["gold"]) > 10
    clean = ocr_eval._score(s[0]["gold"], s[0]["clean"])
    assert clean["char_errors"] / clean["chars"] < 0.05
