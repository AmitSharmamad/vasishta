"""The tree of forked chats: who is above and below whom, and what a chat may fork, join or stop."""

import pytest

from vasishta.kernel.process import tree
from vasishta.world.core.refusals import Refusal, Refused

#: a forked b and c; b forked d; d forked e.
CHILDREN = {"a": ["b", "c"], "b": ["d"], "d": ["e"]}


def test_above_is_the_parents_nearest_first_and_none_for_a_chat_the_user_opened() -> None:
    assert tree.above(CHILDREN, "e") == ["d", "b", "a"]
    assert tree.above(CHILDREN, "a") == []


def test_below_is_every_chat_forked_from_it_and_from_those_nearest_first() -> None:
    assert tree.below(CHILDREN, "a") == ["b", "c", "d", "e"]
    assert tree.below(CHILDREN, "c") == []


def test_a_chat_three_forks_deep_may_not_fork() -> None:
    tree.fork(CHILDREN, [], "d")
    with pytest.raises(Refused) as refused:
        tree.fork(CHILDREN, [], "e")
    assert refused.value.refusal == Refusal.NOT_ALLOWED


def test_a_chat_with_the_most_forks_running_may_not_fork_until_one_ends() -> None:
    children = {"a": [str(one) for one in range(tree.RUNNING_MOST)]}
    tree.fork(children, children["a"][1:], "a")
    with pytest.raises(Refused) as refused:
        tree.fork(children, children["a"], "a")
    assert refused.value.refusal == Refusal.NOT_ALLOWED


def test_a_chat_joins_any_chat_but_itself_or_one_it_was_forked_from() -> None:
    tree.join(CHILDREN, "b", ["c", "d", "e"])
    for one in ("b", "a"):
        with pytest.raises(Refused) as refused:
            tree.join(CHILDREN, "b", [one])
        assert refused.value.refusal == Refusal.NOT_ALLOWED


def test_a_chat_stops_only_chats_below_it() -> None:
    tree.stop(CHILDREN, "a", ["b", "e"])
    for one in ("c", "a", "b"):
        with pytest.raises(Refused) as refused:
            tree.stop(CHILDREN, "b", [one])
        assert refused.value.refusal == Refusal.NOT_ALLOWED
