"""The relation layer's reading of a grader's reply, in every shape seen so far."""

import json

from harness.judge import choice_of, number_of, parsed, read_model_answers, text_of_raw
from vasishta.kernel.citation.check import Cited

CITED = [Cited(pointer="user#000000000001", role="ask", text="list my repos"), Cited(pointer="result#000000000002", role="result", text="x")]


def test_numbers_in_every_shape() -> None:
    assert number_of(0.8) == 0.8 and number_of("0.9") == 0.9 and number_of(2) == 1.0
    assert number_of({"noul": 0.7}) == 0.7 and number_of({"answer": "holds"}) == 1.0
    assert number_of("fails") == 0.0 and number_of(True) == 1.0 and number_of("maybe") is None


def test_choices_in_every_shape() -> None:
    assert choice_of("supports") == ("supports", 1.0)
    assert choice_of({"choice": "partly", "confidence": 0.6}) == ("partly", 0.6)
    assert choice_of({"choice": "nonsense"}) is None


def test_opus_blocks_are_read_as_their_text() -> None:
    blocks = [{"type": "thinking", "thinking": "...", "signature": "s"}, {"type": "text", "text": '{"ask:user#000000000001": 0.95, "result:result#000000000002": {"noul": 0.2}, "reason": "holds"}'}]
    text = text_of_raw(json.dumps(blocks))
    answers = parsed(text)
    judgment = read_model_answers(answers, CITED)
    assert [(l.question, l.answer, l.strength) for l in judgment.links] == [("ask", "holds", 0.95), ("result", "fails", 0.2)]
    assert judgment.reason == "holds" and judgment.reason_strength == 1.0


def test_prose_around_the_json_is_tolerated_and_no_json_is_unjudged() -> None:
    assert parsed('Sure. {"reason": 1} done') == {"reason": 1}
    judgment = read_model_answers(parsed("no json here"), CITED)
    assert all(l.answer == "unjudged" for l in judgment.links) and judgment.reason == "unjudged"
