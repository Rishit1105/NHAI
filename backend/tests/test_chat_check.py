"""The chat assistant's model-written text is checked: figures and references not in its facts are named."""
from app.chat import check_answer, check_note

FACTS = "Part 3 Km 12+400 to Km 18+000: 62.5 % complete. Design speed 100 km/h per IRC:SP:84-2019 Cl. 2.2."


def test_supported_answer():
    c = check_answer("Part 3 is 62.5 % complete; it is designed for 100 km/h (IRC:SP:84, Cl. 2.2).", FACTS)
    assert c["missing"] == [] and c["checked"] >= 3
    assert "all" in check_note(c)


def test_invented_figure_and_clause_are_named():
    c = check_answer("Part 3 is 71.4 % complete and IRC:SP:87 Cl. 9.6 asks for 120 km/h.", FACTS)
    assert any("71.4" in m for m in c["missing"]) and any("120" in m for m in c["missing"])
    assert any("SP:87" in m or "SP87" in m.replace(":", "") for m in c["missing"])
    assert "model's own knowledge" in check_note(c)


def test_list_numbers_are_not_checked():
    assert check_answer("1. Clear the site. 2. Lay two layers.", "")["checked"] == 0
