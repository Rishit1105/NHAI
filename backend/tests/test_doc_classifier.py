import shutil

from app import doc_classifier as D
from app.config import DATA
from app.pipeline import discover


def test_held_out_corridors():
    e = D.evaluate()
    assert e["documents"] >= 100 and e["accuracy"] >= 0.95


def test_a_file_with_a_meaningless_name_is_placed(tmp_path):
    src = DATA / "synthetic_dpr" / "nh275"
    shutil.copy(next(src.glob("Schedule B*.pdf")), tmp_path / "doc_7.pdf")
    shutil.copy(next(src.glob("Cost Estimate*.xlsx")), tmp_path / "upload (3).xlsx")
    got = {f["file"]: f for f in discover(tmp_path)}
    assert got["doc_7.pdf"]["role"] == "schedule_b" and got["doc_7.pdf"]["content_role"] == "schedule_b"
    assert got["upload (3).xlsx"]["role"] == "cost_estimate" and got["upload (3).xlsx"]["classified_by"] == "content"


def test_a_misnamed_file_is_flagged(tmp_path):
    src = DATA / "synthetic_dpr" / "nh275"
    shutil.copy(next(src.glob("Traffic Survey*.pdf")), tmp_path / "Pavement Design Report.pdf")
    f = discover(tmp_path)[0]
    assert f["role"] == "pavement_report" and f["content_role"] == "traffic_report" and f["mismatch"]
