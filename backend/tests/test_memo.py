from app import memo
from app.twin.model import _review_cache


def test_memo_is_bilingual_and_keeps_findings_verbatim():
    r = _review_cache("nh275")
    h = memo.render(r, {}, "bi", synthetic=True)
    o = r["observations"][0]
    assert "टिप्पणी ज्ञापन" in h and "Observation memo" in h and "अति गंभीर" in h
    assert memo._e(o["title"]) in h and "मशीनी अनुवाद नहीं" in h
    assert "कृत्रिम डीपीआर" in h and "मसौदा" in h                  # synthetic and draft are both stated
    assert h.count('class="obs ') == sum(1 for x in r["observations"] if x.get("status", "pending_review") == "pending_review")


def test_only_accepted_once_an_officer_has_decided():
    r = _review_cache("nh275")
    a, b = r["observations"][0]["id"], r["observations"][1]["id"]
    h = memo.render(r, {a: {"status": "accepted"}, b: {"status": "rejected"}}, "en")
    assert h.count('class="obs ') == 1 and "मसौदा" not in h and "class=\"flag\"" not in h and "<html lang=\"en\">" in h


def test_word_memo():
    import io
    from docx import Document
    r = _review_cache("nh275")
    d = Document(io.BytesIO(memo.docx(r, {}, "bi", synthetic=True)))
    text = "\n".join(p.text for p in d.paragraphs)
    assert "टिप्पणी ज्ञापन" in text and r["observations"][0]["title"] in text and "कृत्रिम" in text
    assert len(d.tables) == 2 + sum(1 for o in r["observations"] if o.get("status", "pending_review") == "pending_review")
