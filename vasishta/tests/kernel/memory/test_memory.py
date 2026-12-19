"""The memory row: written with its vector, found by nearness and use, revised, removed."""

import pytest

from tests.conftest import Connection
from tests.world.fakes import USER, vector
from vasishta.kernel.memory.log import Log
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import short
from vasishta.world.core.refusals import Refused


async def test_nearest_ranks_by_meaning_and_held_lists_the_users_rows(
    connection: Connection,
) -> None:
    first = await Memory.write(
        connection, USER, "fact", "the shop ships on Mondays", vector("mondays")
    )
    second = await Memory.write(
        connection, USER, "procedure", "refund: open the order", vector("refund")
    )
    found = await Memory.nearest(connection, USER, vector("refund"), 3)
    assert [m.id for m in found] == [second.id, first.id]
    assert found[0].similarity == pytest.approx(1.0)
    assert found[0].kind == "procedure"
    nearer, farther = found[0].similarity, found[1].similarity
    assert nearer is not None  # a lookup scores every memory
    assert farther is not None
    assert nearer > farther
    assert (found[0].shown, found[0].used) == (0, 0)
    only = await Memory.nearest(connection, USER, vector("refund"), 3, "fact")
    assert [m.id for m in only] == [first.id]
    # inside one transaction now() is one instant, so the order of two fresh rows is a tie
    assert {m.id for m in await Memory.held(connection, USER)} == {first.id, second.id}


async def test_get_and_by_prefixes_take_the_twelve_characters_the_model_sees(
    connection: Connection,
) -> None:
    kept = await Memory.write(connection, USER, "fact", "x", vector("x"))
    assert await Memory.get(connection, short(kept.id), USER) == kept
    assert await Memory.by_prefixes(connection, USER, [short(kept.id), "0" * 12]) == [kept]
    with pytest.raises(Refused, match="no memory"):
        await Memory.get(connection, short(kept.id), USER.__class__(int=1))


async def test_revise_changes_only_what_is_given_and_remove_ends_it(
    connection: Connection,
) -> None:
    kept = await Memory.write(connection, USER, "fact", "old", vector("old"))
    changed = await kept.revise(connection, None, "new", vector("new"))
    assert changed.body == "new"
    assert changed.kind == "fact"
    assert changed.updated_at >= kept.updated_at
    assert (await Memory.nearest(connection, USER, vector("new"), 1))[
        0
    ].similarity == pytest.approx(1.0)
    kind = await changed.revise(connection, "procedure", None, None)
    assert kind.kind == "procedure"
    assert kind.body == "new"
    await kind.remove(connection)
    assert await Memory.held(connection, USER) == []


async def test_nearest_weighs_by_use_and_gives_n_of_each_kind(connection: Connection) -> None:
    ignored = await Memory.write(connection, USER, "fact", "refund", vector("refund"))
    fresh = await Memory.write(connection, USER, "fact", "refunds", vector("refund"))
    for step in range(10):
        await Log.write(connection, "c1", "", f"m{step}", {ignored.id}, set())
    found = await Memory.nearest(connection, USER, vector("refund"), 2)
    assert [m.id for m in found] == [fresh.id, ignored.id]
    assert [m.similarity for m in found] == [pytest.approx(1.0), pytest.approx(1.0)]
    assert [(m.shown, m.used) for m in found] == [(0, 0), (10, 0)]
    steps = await Memory.write(connection, USER, "procedure", "refund: open", vector("refund!"))
    one_each = await Memory.nearest(connection, USER, vector("refund"), 1)
    assert {m.id for m in one_each} == {fresh.id, steps.id}
    rest = await Memory.nearest(connection, USER, vector("refund"), 1, skip=[fresh.id])
    assert {m.id for m in rest} == {ignored.id, steps.id}
    among = await Memory.among(connection, USER, [steps.id, fresh.id])
    assert {m.id for m in among} == {fresh.id, steps.id}  # one transaction: one instant, a tie
    assert [m.id for m in await Memory.nearest(connection, USER, vector("refund"), 5)] == [
        fresh.id,
        steps.id,
        ignored.id,
    ]


async def test_nearest_weighs_the_calls_that_held_up_against_those_that_did_not(
    connection: Connection,
) -> None:
    sound = await Memory.write(connection, USER, "fact", "refund", vector("refund"))
    shaky = await Memory.write(connection, USER, "fact", "refunds", vector("refund"))
    for step in range(3):
        await Log.write(connection, f"c{step}", "", f"a{step}", {sound.id}, {sound.id})
        await Log.answered(connection, f"c{step}", [short(sound.id)], "200", held_up=True)
        await Log.write(connection, f"c{step}", "", f"b{step}", {shaky.id}, {shaky.id})
        await Log.answered(connection, f"c{step}", [short(shaky.id)], "404", held_up=False)
    found = await Memory.nearest(connection, USER, vector("refund"), 2)
    assert [m.id for m in found] == [sound.id, shaky.id]
    assert [(m.shown, m.used) for m in found] == [(3, 3), (3, 3)]
    assert [(m.upheld, m.failed) for m in found] == [(3, 0), (0, 3)]


async def test_nearest_weighs_old_rows_less_than_recent_ones(connection: Connection) -> None:
    long_ago = await Memory.write(connection, USER, "fact", "refund", vector("refund"))
    lately = await Memory.write(connection, USER, "fact", "refunds", vector("refund"))
    for step in range(5):
        await Log.write(connection, "c1", "", f"a{step}", {long_ago.id}, set())
        await Log.write(connection, "c1", "", f"b{step}", {lately.id}, set())
    await connection.execute(
        "UPDATE agent.memory_log SET at = now() - interval '2 years' WHERE memory_id = %s",
        (long_ago.id,),
    )
    found = await Memory.nearest(connection, USER, vector("refund"), 2)
    assert [m.id for m in found] == [long_ago.id, lately.id]
    assert [(m.shown, m.used) for m in found] == [(5, 0), (5, 0)]  # the counts shown stay whole


async def test_held_carries_the_log_and_lists_the_most_used_first(connection: Connection) -> None:
    quiet = await Memory.write(connection, USER, "fact", "quiet", vector("quiet"))
    busy = await Memory.write(connection, USER, "fact", "busy", vector("busy"))
    await Log.write(connection, "chat", "", "m1", {quiet.id, busy.id}, {busy.id})
    await Log.write(connection, "chat", "", "m2", {busy.id}, {busy.id})
    held = await Memory.held(connection, USER)
    assert [m.id for m in held] == [busy.id, quiet.id]
    assert (held[0].shown, held[0].used) == (2, 2)
    assert held[0].last_used_at is not None
    assert (held[1].shown, held[1].used, held[1].last_used_at) == (1, 0, None)


async def test_pinning_one_memory_unpins_the_other_and_rule_finds_it(
    connection: Connection,
) -> None:
    first = await Memory.write(
        connection, USER, "procedure", "name a memory only when it steered", vector("rule")
    )
    second = await Memory.write(
        connection, USER, "fact", "the shop ships on Mondays", vector("mondays")
    )
    assert await Memory.rule(connection, USER) is None
    pinned = await first.revise(connection, None, None, None, pinned=True)
    assert pinned.pinned
    assert pinned.body == first.body
    rule = await Memory.rule(connection, USER)
    assert rule is not None
    assert (rule.id, rule.shown, rule.used) == (first.id, 0, 0)
    moved = await second.revise(connection, None, None, None, pinned=True)
    assert moved.pinned
    assert not (await Memory.get(connection, short(first.id), USER)).pinned
    rule = await Memory.rule(connection, USER)
    assert rule is not None
    assert rule.id == second.id
    unpinned = await moved.revise(connection, "fact", None, None, pinned=False)
    assert (unpinned.pinned, unpinned.kind) == (False, "fact")
    assert await Memory.rule(connection, USER) is None
