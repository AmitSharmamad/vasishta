"""One statement on a real database: how it ends in time, out of time, cut off and cancelled."""

import asyncio
from collections.abc import AsyncIterator
from uuid import uuid4

import pytest
from psycopg.conninfo import make_conninfo

from tests.world.databases.postgres.tables import DSN, OUTSIDE, Made, Relay, making, relaying, run
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts

SHORT = Timeouts(total_s=0.2)
#: Long enough for the first rows on a busy database, far short of the statements cut off here.
ROOM = Timeouts(total_s=1)


@pytest.fixture
async def made() -> AsyncIterator[Made]:
    async with making() as made:
        yield made


async def failed(statement: str, dsn: str, timeouts: Timeouts | None = None) -> Refused:
    with pytest.raises(Refused) as refused:
        await run(statement, dsn=dsn, timeouts=timeouts)
    assert refused.value.refusal is Refusal.UNREACHABLE
    return refused.value


async def test_rows_are_kept_up_to_the_cap_and_a_result_that_just_fits_is_whole() -> None:
    cut = await run("SELECT generate_series(1, 1000)", cap=24)
    assert (cut.rows, cut.rowcount, cut.ended) == ([[b"1"], [b"2"]], 1000, "cap")
    whole = await run("SELECT generate_series(1, 2)", cap=24)
    assert (whole.rows, whole.rowcount, whole.ended) == ([[b"1"], [b"2"]], 2, "closed")


async def test_a_change_past_the_cap_runs_to_its_end_and_stays(made: Made) -> None:
    statement = (
        f"INSERT INTO {made.name}.tasks (id, title) SELECT i, i FROM generate_series(3, 5000) i "
        "RETURNING id"
    )
    sent = await run(statement, cap=24)
    assert (sent.rows, sent.rowcount, sent.ended) == ([[b"3"], [b"4"]], 4998, "cap")
    assert len(await made.titles()) == 5000


async def test_at_the_deadline_the_statement_is_cancelled_in_the_database(made: Made) -> None:
    name = f"postgres_{uuid4().hex}"
    dsn = make_conninfo(DSN, application_name=name)
    changing = f"UPDATE {made.name}.tasks SET title = pg_sleep(10)::text"
    for statement in ("SELECT pg_sleep(10)", changing):
        refused = await failed(statement, dsn, SHORT)
        assert refused.message.startswith("no answer within the call's deadline")
        assert await made.holds(name, 0)
    assert await made.titles() == ["water 100% of the plants", "rest"]


async def test_rows_that_came_before_the_answer_was_cut_off_are_kept() -> None:
    late = "SELECT i, pg_sleep(CASE i WHEN 2000 THEN 10 ELSE 0 END) FROM generate_series(1, 2000) i"
    for statement, cap in ((late, 1024 * 1024), ("SELECT generate_series(1, 1000000000)", 24)):
        sent = await run(statement, timeouts=ROOM, cap=cap)
        assert (sent.ended, sent.rowcount, sent.error) == ("deadline", None, None)
        assert sent.columns is not None
        assert [row[0] for row in sent.rows[:2]] == [b"1", b"2"]


async def test_a_time_limit_the_database_sets_is_kept() -> None:
    dsn = make_conninfo(DSN, options="-c statement_timeout=100")
    sent = await run("SELECT pg_sleep(10)", dsn=dsn)
    assert sent.error is not None
    assert sent.error.sqlstate == "57014"


async def test_a_change_whose_answer_never_came_may_have_been_made(made: Made) -> None:
    change = f"UPDATE {made.name}.tasks SET title = 'unheard'"
    for relay, timeouts, said in (
        (Relay(drops=True), Timeouts(), "the connection was lost before the answer"),
        (Relay(), SHORT, "no answer within the call's deadline"),
    ):
        await made.connection.execute(f"UPDATE {made.name}.tasks SET title = 'before'".encode())
        async with relaying(relay) as dsn:
            refused = await failed(change, dsn, timeouts)
        assert refused.message == f"{said}; it may or may not have been carried out"
        assert relay.heard.count(change.encode()) == 1
        assert await made.titles() == ["unheard", "unheard"]


async def test_a_server_that_never_greets_is_given_up_on() -> None:
    async with relaying(Relay(mark=b"")) as dsn:
        refused = await failed("SELECT 1", dsn, Timeouts(connect_s=1))
    assert refused.message == "no connection within 1 s"


async def test_off_this_machine_nothing_is_said_before_the_wire_is_encrypted() -> None:
    relay = Relay()
    async with relaying(relay) as dsn:
        refused = await failed("SELECT 1", make_conninfo(dsn, host=OUTSIDE, sslmode="disable"))
    assert "sslmode is require" in refused.message
    #: The request for encryption: its length, 8, and the number that stands for it.
    assert relay.heard == (8).to_bytes(4) + (80877103).to_bytes(4)


async def test_every_call_closes_its_connection_a_cancelled_one_too(made: Made) -> None:
    name = f"postgres_{uuid4().hex}"
    dsn = make_conninfo(DSN, application_name=name)
    await run("SELECT generate_series(1, 1000)", dsn=dsn, cap=24)
    await run("SELECT nothing", dsn=dsn)
    assert await made.holds(name, 0)
    running = asyncio.create_task(run("SELECT pg_sleep(60)", dsn=dsn))
    assert await made.holds(name, 1)
    running.cancel()
    with pytest.raises(asyncio.CancelledError):
        await running
    assert await made.holds(name, 0)


async def test_what_no_transaction_may_hold_runs(made: Made) -> None:
    for statement in (
        f"VACUUM {made.name}.tasks",
        f"CREATE INDEX CONCURRENTLY ON {made.name}.tasks (title)",
    ):
        sent = await run(statement)
        assert (sent.error, sent.rowcount) == (None, None)
