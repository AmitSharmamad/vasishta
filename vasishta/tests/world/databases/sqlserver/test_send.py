"""One statement on a real SQL Server: how it ends in time, out of time, cut off and refused."""

from uuid import uuid4

import pytest

from tests.world.databases.sqlserver.server import addressed, port, run
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.sqlserver.call import Scalar, SqlserverCall
from vasishta.world.databases.sqlserver.send import send

__all__ = ["port"]

SHORT = Timeouts(connect_s=5, total_s=1)
WRONG = uuid4().hex
#: A thousand rows of a number each, made by the server with no table.
THOUSAND = "SELECT value FROM GENERATE_SERIES(1, 1000)"
#: More rows than are read in a second; the cap keeps few, the rest are read past.
ENDLESS = "SELECT value FROM GENERATE_SERIES(1, 1000000000)"


async def test_rows_are_kept_up_to_the_cap_and_a_result_that_just_fits_is_whole(port: int) -> None:
    cut = await run(port, THOUSAND, cap=200)
    assert (cut.columns, cut.ended) == (["value"], "cap")
    assert 0 < len(cut.rows) < 1000
    assert cut.rows[:2] == [(1,), (2,)]
    whole = await run(port, "SELECT value FROM GENERATE_SERIES(1, 2)")
    assert (whole.rows, whole.ended, whole.error) == ([(1,), (2,)], "closed", None)


async def test_a_change_past_the_cap_runs_to_its_end_and_stays(port: int) -> None:
    table = f"tempdb.dbo.t_{uuid4().hex}"
    made = await run(port, f"CREATE TABLE {table} (id int)")
    assert (made.columns, made.rowcount, made.error) == (None, None, None)
    statement = f"INSERT INTO {table} OUTPUT inserted.id SELECT value FROM GENERATE_SERIES(1, 1000)"
    cut = await run(port, statement, cap=200)
    assert cut.ended == "cap"
    assert (await run(port, f"SELECT COUNT(*) FROM {table}")).rows == [(1000,)]
    counted = await run(port, f"UPDATE {table} SET id = id + ? WHERE id <= ?", 1, 10)
    assert (counted.columns, counted.rowcount) == (None, 10)
    await run(port, f"DROP TABLE {table}")


async def test_the_deadline_cancels_the_statement_on_the_server(port: int) -> None:
    with pytest.raises(Refused) as refused:
        await run(port, "WAITFOR DELAY '00:00:30'", timeouts=SHORT)
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert refused.value.message.startswith("no answer within the call's deadline")
    asked = "SELECT COUNT(*) FROM sys.dm_exec_requests WHERE command = 'WAITFOR'"
    assert (await run(port, asked)).rows == [(0,)]


async def test_a_database_error_comes_back_in_its_own_words(port: int) -> None:
    sent = await run(port, "SELECT * FROM dbo.nowhere")
    assert sent.error is not None
    assert (sent.error.number, sent.error.state) == (208, "42S02")
    assert sent.error.message == "[Microsoft][SQL Server]Invalid object name 'dbo.nowhere'."
    assert (sent.columns, sent.rows) == (None, [])


async def test_a_wrong_password_and_a_closed_port_are_told_apart(port: int) -> None:
    call = SqlserverCall(service="sales", statement="SELECT 1")
    wrong = [
        (addressed(port, password=WRONG), Refusal.CREDENTIAL_REJECTED),
        (addressed(1), Refusal.UNREACHABLE),
    ]
    for given, refusal in wrong:
        with pytest.raises(Refused) as refused:
            await send(call, given, SHORT, 1024)
        assert refused.value.refusal is refusal
        assert WRONG not in refused.value.message


async def test_values_go_as_parameters_never_into_the_statement(port: int) -> None:
    said = "'; DROP TABLE x; --"
    values: list[Scalar] = [said, 7, None, True]
    sent = await run(port, "SELECT ?, ?, ?, ?", *values)
    assert sent.rows == [tuple(values)]


async def test_every_statement_of_a_batch_runs_and_the_first_table_comes_back(port: int) -> None:
    table = f"tempdb.dbo.t_{uuid4().hex}"
    batch = (
        f"CREATE TABLE {table} (id int); INSERT INTO {table} VALUES (1), (2); "
        f"SELECT id FROM {table}; SELECT 9 AS other; DELETE FROM {table} WHERE id = 1"
    )
    sent = await run(port, batch)
    assert (sent.columns, sent.rows, sent.rowcount, sent.error) == (["id"], [(1,), (2,)], 1, None)
    assert (await run(port, f"SELECT id FROM {table}")).rows == [(2,)]
    await run(port, f"DROP TABLE {table}")


async def test_an_error_later_in_a_batch_comes_back_after_the_rows_before_it(port: int) -> None:
    sent = await run(port, "SELECT 1 AS a; SELECT * FROM dbo.nowhere")
    assert (sent.columns, sent.rows) == (["a"], [(1,)])
    assert sent.error is not None
    assert sent.error.number == 208


async def test_the_deadline_cuts_the_rows_between_two_reads_and_stops_the_server(port: int) -> None:
    sent = await run(port, ENDLESS, timeouts=SHORT, cap=200)
    assert (sent.columns, sent.ended) == (["value"], "deadline")
    assert 0 < len(sent.rows) < 1000
    assert sent.elapsed_ms < 5000
    asked = (
        "SELECT COUNT(*) FROM sys.dm_exec_requests r "
        "CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t WHERE r.session_id <> @@SPID "
        "AND t.text LIKE '%GENERATE_SERIES(1, 1000000000)%'"
    )
    assert (await run(port, asked)).rows == [(0,)]


async def test_values_the_driver_cannot_send_are_refused_as_the_call(port: int) -> None:
    wrong: list[tuple[str, list[Scalar]]] = [
        ("SELECT ?", [2**63]),
        ("SELECT %(x)s", [1]),
        ("SELECT ?", ["\ud800"]),
        ("SELECT '\ud800'", []),
    ]
    for statement, values in wrong:
        with pytest.raises(Refused) as refused:
            await run(port, statement, *values)
        assert refused.value.refusal is Refusal.MALFORMED_CALL, statement
