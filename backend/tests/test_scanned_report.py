"""A scanned report (pages with no text layer) is read by local OCR, and its values keep their page and box."""
import pymupdf
import pytest

from app.drawings import ocr
from app.ingest.pdfdoc import load_pdf

pytestmark = pytest.mark.skipif(not ocr.available(), reason="Tesseract is not installed")


def _scan(tmp_path):
    src = pymupdf.open()
    pg = src.new_page()
    pg.insert_text((72, 100), "DETAILED PROJECT REPORT", fontsize=18)
    pg.insert_text((72, 160), "Design speed 100 km/h", fontsize=14)
    pg.insert_text((72, 200), "Project length 49.821 km", fontsize=14)
    pix = pg.get_pixmap(dpi=200)
    out = pymupdf.open()
    p2 = out.new_page(width=pg.rect.width, height=pg.rect.height)
    p2.insert_image(p2.rect, pixmap=pix)                     # an image only: no text layer, like a scanner's output
    f = tmp_path / "scan.pdf"
    out.save(f)
    assert pymupdf.open(f)[0].get_text().strip() == ""
    return f


def test_scanned_report_is_read(tmp_path):
    d = load_pdf(str(_scan(tmp_path)), "dpr_main")
    assert d.ocr_pages == [1]
    text = " ".join(t.text for t in d.tokens)
    assert "Design speed 100" in text and "49.821" in text
    tok = next(t for t in d.tokens if "49.821" in t.text)
    assert tok.page == 1 and 150 < tok.bbox[1] < 215               # the value keeps its place on the page


def test_text_pdf_is_not_ocred(tmp_path):
    doc = pymupdf.open()
    doc.new_page().insert_text((72, 100), "Schedule B design speed 100 km/h", fontsize=12)
    f = tmp_path / "t.pdf"
    doc.save(f)
    assert load_pdf(str(f), "schedule_b").ocr_pages == []
