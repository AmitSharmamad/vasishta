"""One statement on a real server: its rows to the cap, its errors, and its deadline."""

import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from uuid import uuid4

import httpx
import pytest
from pydantic import SecretStr

from tests.world.databases.clickhouse.server import AUTH, PASSWORD, USER, port, run
from vasishta.config import load
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.clickhouse.call import ClickhouseCall
from vasishta.world.databases.clickhouse.checks import check
from vasishta.world.databases.clickhouse.config import ClickhouseConfig
from vasishta.world.databases.clickhouse.result import read
from vasishta.world.databases.clickhouse.send import send

__all__ = ["port"]

SHORT = Timeouts(connect_s=1, total_s=0.5)
#: A statement that takes about ten seconds, a hundred rows at a time.
SLOW = "SELECT number, sleepEachRow(0.01) FROM numbers(1000) SETTINGS max_block_size = 100"


async def unanswered(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    """Takes the connection and never says a word."""
    await reader.read()
    writer.close()


@pytest.fixture
async def table(port: int) -> AsyncIterator[str]:
    """A table of the test's own with three tasks, dropped after."""
    name = f"default.tasks_{uuid4().hex}"
    made = await run(port, f"CREATE TABLE {name} (id UInt64, title String) ENGINE = Memory")
    assert made.code is None, made.body
    filled = await run(port, f"INSERT INTO {name} VALUES (1, 'a'), (2, 'b'), (3, 'c')")
    assert filled.code is None, filled.body
    yield name
    await run(port, f"DROP TABLE {name}")


async def test_the_rows_come_whole_and_a_change_answers_nothing(port: int, table: str) -> None:
    config = load()
    rows = read(await run(port, f"SELECT id, title FROM {table} ORDER BY id"), config, 10**6)
    assert (rows.columns, rows.types) == (["id", "title"], ["UInt64", "String"])
    assert (rows.rows, rows.ended, rows.error) == ([[1, "a"], [2, "b"], [3, "c"]], "closed", None)
    change = read(await run(port, f"INSERT INTO {table} VALUES (4, 'd')"), config, 10**6)
    assert (change.columns, change.rows, change.text, change.error) == (None, None, None, None)


async def test_rows_are_kept_up_to_the_cap_and_a_row_cut_in_two_is_left_out(port: int) -> None:
    sent = await run(port, "SELECT number FROM numbers(100000)", cap=40)
    response = read(sent, load(), 10**6)
    assert sent.ended == "cap"
    assert len(sent.body) == 40
    assert (response.columns, response.types) == (["number"], ["UInt64"])
    assert response.rows == [[0], [1], [2], [3]]
    assert response.ended == "cap"


async def test_values_bind_by_name_and_type(port: int) -> None:
    sent = await run(
        port,
        "SELECT {id:UInt64} + 1, {s:String}, {n:Nullable(String)}, {b:Bool}",
        {"id": 7, "s": "it's 'q'", "n": None, "b": True},
    )
    assert read(sent, load(), 10**6).rows == [[8, "it's 'q'", None, True]]


async def test_a_text_with_backslashes_tabs_and_lines_arrives_as_it_was_given(port: int) -> None:
    given = ["C:\\new", "\\N", "a\tb\nc", "\\\\t"]
    sent = await run(
        port,
        "SELECT {a:String}, {b:String}, {c:String}, {d:String}",
        dict(zip("abcd", given, strict=True)),
    )
    assert read(sent, load(), 10**6).rows == [given]


async def test_an_error_after_rows_have_been_made_comes_back_as_an_error(port: int) -> None:
    statement = "SELECT throwIf(number = 500000) FROM numbers(1000000)"
    response = read(await run(port, statement), load(), 10**6)
    assert response.error is not None
    assert response.error.code == 395
    assert (response.rows, response.text) == (None, None)


async def gateway(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    """A proxy in front with nothing behind it: a 502 and a page of its own."""
    await reader.readuntil(b"\r\n\r\n")
    writer.write(
        b"HTTP/1.1 502 Bad Gateway\r\nContent-Type: text/html\r\nContent-Length: 11\r\n"
        b"Connection: close\r\n\r\nBad Gateway"
    )
    await writer.drain()
    writer.close()


async def test_another_server_answering_an_error_status_is_an_error() -> None:
    server = await asyncio.start_server(gateway, "127.0.0.1", 0)
    proxy = server.sockets[0].getsockname()[1]
    try:
        sent = await run(proxy, "SELECT 1")
    finally:
        server.close()
    response = read(sent, load(), 10**6)
    assert response.error is not None
    assert (response.error.code, response.error.message) == (502, "Bad Gateway")
    assert (response.rows, response.text) == (None, None)


async def test_an_error_comes_back_with_its_code_its_text_and_no_rows(port: int) -> None:
    response = read(await run(port, "SELECT * FROM default.nothing_here"), load(), 10**6)
    assert response.error is not None
    assert response.error.code == 60
    assert "Unknown table expression identifier" in response.error.message
    assert response.rows is None


async def test_the_server_stops_a_slow_statement_at_the_deadline(port: int) -> None:
    started = asyncio.get_running_loop().time()
    response = read(await run(port, SLOW, timeouts=SHORT), load(), 10**6)
    assert asyncio.get_running_loop().time() - started < 3
    assert response.error is not None
    assert response.error.code == 159


async def test_a_format_of_the_statements_own_comes_back_as_its_text(port: int) -> None:
    response = read(await run(port, "SELECT 1, 'a' FORMAT CSV"), load(), 10**6)
    assert (response.text, response.rows, response.columns) == ('1,"a"\n', None, None)


async def test_a_wrong_password_or_one_beyond_ascii_is_refused_without_repeating_it(
    port: int,
) -> None:
    config = ClickhouseConfig(url=f"http://127.0.0.1:{port}", version="25.8", hash="")
    prepared = check(ClickhouseCall(service="s", statement="SELECT 1"), config, AUTH)
    for wrong in [uuid4().hex, "päss密"]:
        secret = SecretStr(f"{USER}:{wrong}")
        attachment = prepared.scheme.attach(secret, prepared.request, datetime.now(UTC))
        async with httpx.AsyncClient() as http:
            with pytest.raises(Refused) as refused:
                await send(http, prepared, attachment, 1024)
        assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED
        assert wrong not in refused.value.message
        assert PASSWORD not in refused.value.message


async def test_a_server_that_never_answers_is_cut_off_at_the_deadline() -> None:
    server = await asyncio.start_server(unanswered, "127.0.0.1", 0)
    silent = server.sockets[0].getsockname()[1]
    try:
        with pytest.raises(Refused) as refused:
            await run(silent, "SELECT 1", timeouts=Timeouts(total_s=0.2))
    finally:
        server.close()
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert refused.value.message.startswith("no answer within the call's deadline")


async def test_nothing_at_the_port_is_unreachable() -> None:
    server = await asyncio.start_server(unanswered, "127.0.0.1", 0)
    closed = server.sockets[0].getsockname()[1]
    server.close()
    await server.wait_closed()
    with pytest.raises(Refused) as refused:
        await run(closed, "SELECT 1", timeouts=Timeouts(connect_s=1))
    assert refused.value.refusal is Refusal.UNREACHABLE
