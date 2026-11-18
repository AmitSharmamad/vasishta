"""The sentences written down are the paper's own; each is built or says how it will be tried."""

from lab.config import PAPER
from lab.bench import task
from lab.read import tool
from lab.run import CHECKS, rules


def paper() -> str:
    """The paper's text with the marks that sit inside a sentence taken out."""
    return PAPER.read_text().replace("\\texttt{", "").replace("}", "").replace("\\item ", "")


def test_every_sentence_is_in_the_paper_word_for_word() -> None:
    text = paper()
    assert [one.id for one in rules() if one.sentence not in text] == []


def test_every_rule_has_an_id_of_its_own() -> None:
    ids = [one.id for one in rules()]
    assert len(ids) == len(set(ids))


def test_every_rule_is_built_or_says_how_it_will_be_tried() -> None:
    for one in rules():
        if not one.moves:
            assert one.how, one.id
            assert one.twin is None, one.id
            assert one.user is None, one.id
        else:
            assert one.twin is not None, one.id
            assert one.user, one.id
            assert one.how is None, one.id


def test_every_move_and_its_twin_call_the_same_tool() -> None:
    for one in rules():
        for move in one.moves:
            assert one.twin is not None
            assert tool(move) == tool(one.twin), one.id


def test_steps_become_one_chat_of_one_turn_that_ends_in_an_answer() -> None:
    one = next(rule for rule in rules() if rule.id == "held-waits")
    made = task(one.id, str(one.user), [*one.before, *one.moves])
    (turn,) = made["chats"][0]
    assert turn["user"] == one.user
    assert turn["oracle"] == [*one.before, *one.moves, {"answer": "Done."}]


def test_every_check_of_its_own_tries_a_sentence_that_is_written_down() -> None:
    written = {one.id for one in rules() if not one.moves}
    assert set(CHECKS) <= written
