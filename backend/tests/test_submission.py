import pymupdf
from fastapi.testclient import TestClient

from app import submission
from app.main import app

client = TestClient(app)


def test_every_document_is_there_and_opens():
    s = client.get("/api/submission").json()
    for f in s["files"]:
        assert f["size"], f"{f['title']} is missing: run backend/scripts/build_docs.py"
        assert client.get(f"/api/submission/{f['key']}").status_code == 200


def test_only_listed_files_are_served():
    assert client.get("/api/submission/MASTER_PLAN.md").status_code == 404
    assert client.get("/api/submission/..%2FMASTER_PLAN.md").status_code == 404


def test_anything_not_done_says_what_is_short():
    assert all(bool(m[4]) == (m[2] == "partial") for m in submission.MATRIX)


def test_documents_hold_nothing_from_the_sample():
    import re
    for f in submission.DOCS.rglob("0*"):
        if f.suffix in (".md", ".json"):
            assert not re.search(r"sagbara|dediapada|netrang", f.read_text(), re.I), f
    for f in submission.DOCS.rglob("*.pdf"):
        doc = pymupdf.open(f)
        assert not [x for p in doc for x in p.get_links() if str(x.get("uri", "")).startswith("file:") or x.get("file")], f
        assert "/Users/" not in "".join(p.get_text() for p in doc), f
    assert "nh753b" not in (submission.DOCS / "04_Sample_Outputs/observation_register.json").read_text().lower()
