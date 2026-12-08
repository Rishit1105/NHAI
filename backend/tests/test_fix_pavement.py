"""The pavement fix must raise the layer the finding is about, not always BC."""
from app import fixes

PJ = {"layers": {"BC": 50, "DBM": 80, "WMM": 250, "GSB": 200}, "length_km": 100, "msa": 76, "cbr": 8, "civil_cr_km": 14}


class G:
    ch0, ch1 = 0, 100_000

    def clamp(self, ch):
        return ch


def test_raises_the_named_layer():
    o = {"title": "DBM 80 mm in DPR < 100 mm minimum", "extracted": 80, "expected": "≥ 100 mm", "severity_final": "Critical"}
    f = fixes.fix_pavement(o, G(), PJ)
    assert f["title"].startswith("Raise DBM to 100 mm") and "mm DBM" in f["summary"]
    before, after = ({x["name"]: x["mm"] for x in v["layers"]} for v in f["story"]["overlays"][:2])
    assert before == PJ["layers"] and after == {**PJ["layers"], "DBM": 100}
