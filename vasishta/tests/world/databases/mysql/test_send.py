"""One statement on a real MySQL: its rows to the cap, its errors, its deadline and its wire."""

import asyncio
from contextlib import closing
from uuid import uuid4

import pytest

from tests.world.databases.mysql.server import OUTSIDE, database, plain, port, run, string
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts

__all__ = ["database", "port"]

#: A password the server was never given.
WRONG = uuid4().hex
SHORT = Timeouts(connect_s=5, total_s=0.5)
#: A thousand rows, the most a recursive statement makes by MySQL's own default.
SERIES = (
    "WITH RECURSIVE s (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 1000) "
    "SELECT n FROM s"
)
#: The same thousand as new tasks, after the three each database has.
MANY = (
    "WITH RECURSIVE s (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 1000) "
    "SELECT n + 2, n FROM s"
)
#: A first row long enough to leave MySQL's buffer at once, then a second that sleeps.
FIRST = (
    "SELECT IF(n = 1, REPEAT('a', 100000), SLEEP(30)) FROM (SELECT 1 AS n UNION ALL SELECT 2) AS s"
)
#: Statements still running that sleep for half a minute, apart from this one.
SLEEPING = (
    "SELECT count(*) FROM information_schema.PROCESSLIST "
    "WHERE INFO LIKE '%SLEEP(30)%' AND INFO NOT LIKE '%PROCESSLIST%'"
)


async def silent_sign_in(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    """A server that takes the connection and never says a word."""
    await reader.read()
    writer.close()


async def test_rows_are_kept_up_to_the_cap_and_all_of_them_are_counted(port: int) -> None:
    cut = await run(SERIES, given=string(port), cap=12)
    assert (cut.rows, cut.rowcount, cut.ended) == ([[b"1"], [b"2"]], 1000, "cap")
    whole = await run("SELECT 1 UNION ALL SELECT 2", given=string(port), cap=12)
    assert (whole.rows, whole.rowcount, whole.ended) == ([[b"1"], [b"2"]], 2, "closed")
    assert whole.columns is not None
    assert [name for name, _ in whole.columns] == ["1"]


async def test_a_change_runs_whole_whatever_the_cap(port: int, database: str) -> None:
    statement = f"INSERT INTO {database}.tasks (id, title) {MANY}"
    sent = await run(statement, given=string(port), cap=1)
    assert (sent.columns, sent.rows, sent.rowcount, sent.ended) == (None, [], 1000, "closed")
    with closing(plain(port)) as wire:
        cursor = wire.cursor()
        cursor.execute(f"SELECT count(*) FROM {database}.tasks")
        assert cursor.fetchone() == (1003,)


async def test_values_travel_as_parameters_and_a_percent_of_its_own_is_doubled(
    port: int, database: str
) -> None:
    given = string(port, database)
    sent = await run("SELECT title, '100%%' FROM tasks WHERE id = %s", 1, given=given)
    assert sent.rows == [[b"task 1", b"100%"]]
    alone = await run("SELECT '100%'", given=given)
    assert alone.rows == [[b"100%"]]
    wrong = [
        ("SELECT %s, %s", "1"),
        ("SELECT '100%', %s", "1"),
        ("SELECT %s", "\ud800"),
    ]
    for statement, value in wrong:
        with pytest.raises(Refused) as refused:
            await run(statement, value, given=given)
        assert refused.value.refusal is Refusal.MALFORMED_CALL, statement


async def test_the_database_s_own_error_is_the_answer(port: int, database: str) -> None:
    sent = await run("SELECT * FROM nothing_here", given=string(port, database))
    assert sent.error is not None
    assert (sent.error.code, sent.error.state) == (1146, "42S02")
    assert "nothing_here" in sent.error.message
    assert (sent.columns, sent.rows) == (None, [])
    wrong = await run("SELEC 1", given=string(port))
    assert wrong.error is not None
    assert (wrong.error.code, wrong.error.state) == (1064, "42000")


async def test_at_the_deadline_the_statement_is_stopped_on_the_server(port: int) -> None:
    sent = await run(FIRST, given=string(port), timeouts=SHORT)
    # The second row is the one the stop ends; the rows are read no further.
    assert (sent.rows, sent.ended) == ([[b"a" * 100000], [b"1"]], "deadline")
    assert sent.elapsed_ms < 10_000
    with pytest.raises(Refused) as refused:
        await run("DO SLEEP(30)", given=string(port), timeouts=SHORT)
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert "deadline" in refused.value.message
    with closing(plain(port)) as wire:
        cursor = wire.cursor()
        cursor.execute(SLEEPING)
        assert cursor.fetchone() == (0,)


async def test_off_this_machine_the_wire_is_encrypted(port: int) -> None:
    # The server's own certificate is signed by no one a client knows, so it does not check.
    with pytest.raises(Refused) as refused:
        await run("SELECT 1", given=string(port, host=OUTSIDE))
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert "certificate" in refused.value.message


async def test_a_wrong_password_or_port_refuses_without_repeating_it(port: int) -> None:
    with pytest.raises(Refused) as refused:
        await run("SELECT 1", given=string(port), sign_in=f"root:{WRONG}")
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED
    with pytest.raises(Refused) as closed:
        await run("SELECT 1", given="mysql://127.0.0.1:1/", sign_in="root:x", timeouts=SHORT)
    assert closed.value.refusal is Refusal.UNREACHABLE


async def test_a_password_outside_latin1_signs_in(port: int) -> None:
    password = "пароль-" + uuid4().hex
    with closing(plain(port)) as wire:
        wire.cursor().execute("CREATE USER 'reader'@'%%' IDENTIFIED BY %s", (password,))
    try:
        sent = await run("SELECT CURRENT_USER()", given=string(port), sign_in=f"reader:{password}")
        assert sent.rows == [[b"reader@%"]]
    finally:
        with closing(plain(port)) as wire:
            wire.cursor().execute("DROP USER 'reader'@'%'")


async def test_a_server_that_never_answers_the_sign_in_is_unreachable() -> None:
    silent = await asyncio.start_server(silent_sign_in, "127.0.0.1", 0)
    async with silent:
        port = silent.sockets[0].getsockname()[1]
        with pytest.raises(Refused) as refused:
            await run("SELECT 1", given=string(port), sign_in="root:x", timeouts=SHORT)
    assert refused.value.refusal is Refusal.UNREACHABLE


async def test_every_answer_of_a_procedure_is_read_and_a_later_error_is_the_answer(
    port: int, database: str
) -> None:
    given = string(port, database)
    with closing(plain(port)) as wire:
        cursor = wire.cursor()
        cursor.execute(f"CREATE PROCEDURE {database}.two () BEGIN SELECT 1; SELECT 2; END")
        cursor.execute(
            f"CREATE PROCEDURE {database}.broken () BEGIN SELECT 1; SELECT * FROM nothing_here; END"
        )
    two = await run("CALL two()", given=given)
    assert (two.rows, two.error, two.ended) == ([[b"1"]], None, "closed")
    broken = await run("CALL broken()", given=given)
    assert broken.rows == [[b"1"]]
    assert broken.error is not None
    assert broken.error.code == 1146
    after = await run("SELECT 3", given=given)
    assert after.rows == [[b"3"]]
