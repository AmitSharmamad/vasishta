"""A fold hides a stretch of results in order, under a block of its own."""

import pytest

from vasishta.kernel.pointers import fold, hidden, unfold
from vasishta.world.core.refusals import Refused

ORDER = ["a" * 12, "b" * 12, "c" * 12, "d" * 12]


def test_fold_takes_one_result_or_a_range_and_mints_its_block() -> None:
    one = fold("a" * 12, None, "the search")
    assert (one.first, one.last, one.reason) == ("a" * 12, "a" * 12, "the search")
    assert len(one.block) == 12
    stretch = fold("b" * 12, "d" * 12, "the whole build")
    assert (stretch.first, stretch.last) == ("b" * 12, "d" * 12)
    assert stretch.block != one.block


def test_hidden_is_every_result_between_the_edges_whichever_way_round() -> None:
    assert hidden(ORDER, [fold("a" * 12, None, "r")]) == {"a" * 12}
    assert hidden(ORDER, [fold("b" * 12, "d" * 12, "r")]) == {"b" * 12, "c" * 12, "d" * 12}
    assert hidden(ORDER, [fold("d" * 12, "b" * 12, "r")]) == {"b" * 12, "c" * 12, "d" * 12}
    assert hidden(ORDER, [fold("a" * 12, None, "r"), fold("c" * 12, None, "r")]) == {
        "a" * 12,
        "c" * 12,
    }
    assert hidden(ORDER, []) == set()


def test_unfold_removes_the_named_block_and_refuses_an_unknown_one() -> None:
    first, second = fold("a" * 12, None, "r"), fold("c" * 12, "d" * 12, "r")
    assert unfold(ORDER, [first, second], second.block) == [first]
    with pytest.raises(Refused, match="no block"):
        unfold(ORDER, [first], second.block)


def test_unfold_refuses_a_block_inside_another_fold_until_that_one_is_unfolded() -> None:
    inner = fold("a" * 12, None, "r")
    order = ["a" * 12, inner.block, "c" * 12]
    outer = fold(inner.block, "c" * 12, "r")
    with pytest.raises(Refused, match=f"inside block fold#{outer.block}"):
        unfold(order, [inner, outer], inner.block)
    assert unfold(order, [inner, outer], outer.block) == [inner]
