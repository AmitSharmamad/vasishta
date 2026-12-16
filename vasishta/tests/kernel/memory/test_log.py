"""The log's row, what one result is looked up with, and the block."""

from tests.conftest import Connection
from tests.world.fakes import USER, vector
from vasishta.kernel.injection.judge import CUT, Judgment
from vasishta.kernel.memory.log import HEADER, Log, block, observation
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import short, shown


def test_an_observation_is_the_reason_then_the_opening_of_the_result() -> None:
    refused = '{"refusal": "credential_missing", "message": "no credential for github"}'
    assert observation("open the issue", refused) == f"open the issue\n{refused}"
    assert observation("list", "x" * (CUT + 5)) == "list\n" + "x" * CUT


async def test_the_block_shows_each_memory_with_its_nearness_and_counts(
    connection: Connection,
) -> None:
    kept = await Memory.write(connection, USER, "fact", "ships on Mondays", vector("a"))
    steps = await Memory.write(connection, USER, "procedure", "refund: open", vector("b"))
    await Log.write(connection, "chat", "t1", "m1", {kept.id}, {kept.id})
    found = await Memory.nearest(connection, USER, vector("a"), 1)
    assert [m.id for m in found] == [kept.id, steps.id]
    text = block(found)
    today = kept.updated_at.date().isoformat()
    used_on = found[0].last_used_at
    assert used_on is not None
    first = (
        f"- {shown('memory', kept.id)} (fact, 1.00, shown 1, named 1, no calls yet, "
        f"last used {used_on.date().isoformat()}, revised {today}): ships on Mondays"
    )
    nearness = f"{found[1].similarity:.2f}"
    last = (
        f"- {shown('memory', steps.id)} (procedure, {nearness}, shown 0, named 0, no calls yet, "
        f"last used never, revised {today}): refund: open"
    )
    assert text == f"{HEADER}\n{first}\n{last}"
    assert block([]) == ""


async def test_the_log_writes_one_row_per_memory_shown_or_used(connection: Connection) -> None:
    shown = await Memory.write(connection, USER, "fact", "one", vector("one"))
    used = await Memory.write(connection, USER, "fact", "two", vector("two"))
    await Log.write(connection, "chat", "t1", "m1", {shown.id, used.id}, {used.id})
    await Log.write(connection, "chat", "t1", "m2", set(), {used.id})
    rows = await Log.of(connection, used.id)
    assert [(r.message_id, r.shown, r.used, r.answer) for r in rows] == [
        ("m1", True, True, "unjudged"),
        ("m2", False, True, "unjudged"),
    ]
    assert [(r.shown, r.used) for r in await Log.of(connection, shown.id)] == [(True, False)]
    await used.remove(connection)
    assert await Log.of(connection, used.id) == []


async def test_a_held_candidate_is_logged_unshown_with_its_number_and_the_turn_knows_its_present(
    connection: Connection,
) -> None:
    steers = await Memory.write(connection, USER, "fact", "one", vector("one"))
    closed = await Memory.write(connection, USER, "fact", "two", vector("two"))
    verdicts = {steers.id: Judgment(strength=0.9), closed.id: Judgment(strength=0.2)}
    words = {steers.id: "steers", closed.id: "held"}
    await Log.write(connection, "chat", "t1", "m1", {steers.id}, set(), verdicts, words)
    (row,) = await Log.of(connection, closed.id)
    assert (row.shown, row.used, row.answer, row.strength) == (False, False, "held", 0.2)
    assert await Log.present(connection, "chat", "t1") == {steers.id}
    assert await Log.present(connection, "chat", "t2") == set()
    assert await Log.present(connection, "other", "t1") == set()


async def test_the_outcome_lands_on_the_rows_of_the_memories_a_call_named(
    connection: Connection,
) -> None:
    kept = await Memory.write(connection, USER, "fact", "one", vector("one"))
    await Log.write(connection, "chat", "t1", "m1", {kept.id}, {kept.id})
    await Log.write(connection, "chat", "t1", "m2", {kept.id}, set())
    await Log.answered(connection, "chat", [short(kept.id)], "200", held_up=True)
    await Log.answered(connection, "chat", [short(kept.id)], "500", held_up=False)  # first stands
    rows = await Log.of(connection, kept.id)
    assert [(r.message_id, r.outcome, r.held_up) for r in rows] == [
        ("m1", "200", True),
        ("m2", None, None),
    ]
    # the judge finding the memory not needed fails the click; the naming itself stands
    await Log.not_needed(connection, "chat", "m1", [short(kept.id)])
    rows = await Log.of(connection, kept.id)
    assert [(r.message_id, r.used, r.held_up) for r in rows] == [
        ("m1", True, False),
        ("m2", False, None),
    ]


async def test_a_chat_reads_back_what_the_gate_weighed_at_each_reply(
    connection: Connection,
) -> None:
    kept = await Memory.write(connection, USER, "fact", "one", vector("one"))
    judged = {kept.id: Judgment(strength=0.9)}
    await Log.write(connection, "chat", "t1", "m1", {kept.id}, set(), judged, {kept.id: "steers"})
    await Log.answered(connection, "chat", [], "200", held_up=True)  # nothing named, nothing told
    read = await Log.weighed(connection, "chat")
    (one,) = read["m1"]
    assert (one["id"], one["body"], one["answer"]) == (short(kept.id), "one", "steers")
    assert (one["strength"], one["injected"], one["used"], one["held_up"]) == (
        0.9,
        True,
        False,
        None,
    )
