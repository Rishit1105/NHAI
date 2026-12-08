"""Ask the DPR answers from the DPR's own lines, and refuses when they do not hold the answer."""
import pytest

from app import ask as A
from app.twin.model import _review_cache

CID = "nh275"


@pytest.fixture(scope="module")
def review():
    try:
        return _review_cache(CID)
    except Exception:
        pytest.skip("no synthetic DPR")


@pytest.mark.parametrize("q, want", [
    ("What is the design speed?", "120 kmph"),
    ("How many vehicular underpasses are there?", "29"),
    ("How thick is the DBM?", "80 mm"),
    ("What does land acquisition cost?", "3,52,68,88,104"),
    ("total project cost", "56,28,95,15,738"),
    ("How long is the road?", "118.650 km"),
    ("right of way at 20+000", "45"),
    ("How wide is the median?", "5.0 m"),
    ("kitne flyover hain", "2"),
    ("Which curve is at 11+300?", "260"),
])
def test_first_answer(review, q, want):
    a = A.ask(CID, q, review)["answers"]
    assert a and any(want in c for c in a[0]["cells"]), a[:2]


@pytest.mark.parametrize("q", ["What is the toll rate for trucks?", "Is there a metro line?", "Will it rain tomorrow?", "helicopter landing pad", "", "what is the", "minister of highways"])
def test_refuses(review, q):
    assert A.ask(CID, q, review)["answers"] == []


def test_says_what_is_missing(review):
    assert "metro" in A.ask(CID, "metro line", review)["missing"]


def test_every_answer_is_on_its_page(review):
    import pymupdf
    from app.evidence import find_file
    for q in ("design speed", "land acquisition cost", "service road width"):
        for a in A.ask(CID, q, review)["answers"]:
            e = a["evidence"]
            if e.get("page") and e["boxes"]:
                page = pymupdf.open(find_file(e["file"], CID))[e["page"] - 1]
                text = " ".join(page.get_text().split())
                for c in a["cells"]:
                    assert c[:30] in text


def test_indian_digits():
    assert A._num(35268888104) == "35,26,88,88,104" and A._num(999) == "999" and A._num(1234.5) == "1,234.5" and A._num(100000) == "1,00,000" and A._num(-5) == "-5"


def test_finding_is_linked(review):
    assert any(a["findings"] for a in A.ask(CID, "Which curve is at 11+300?", review)["answers"])
