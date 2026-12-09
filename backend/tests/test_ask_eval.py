from app import ask_eval


def test_questions_come_from_the_generator():
    qs = ask_eval.questions("nh275")
    assert len(qs) >= 6 and all(q["gold"] > 0 for q in qs)


def test_ask_finds_true_values_and_refuses_the_rest():
    e = ask_eval.evaluate(["nh275", "ne4"])
    assert e["hit@3"] >= 0.9 and e["refusal_rate"] == 1.0


def test_number_forms():
    assert ask_eval._has("6 | VUP | 29", 29.0) and ask_eval._has("10 x 30 m", 10.0) and not ask_eval._has("290", 29.0)
