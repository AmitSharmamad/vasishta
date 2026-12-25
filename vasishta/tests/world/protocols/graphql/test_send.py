"""Sending over a real socket: what never left, what was not answered, and where reading stops."""

import asyncio
from collections.abc import AsyncIterator

import httpx
import pytest
from pydantic import JsonValue

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.graphql.checks import Prepared
from vasishta.world.protocols.graphql.send import Sent, apply, build, send
from vasishta.world.security.api.calling import Attachment

SHORT = Timeouts(connect_s=0.3, read_s=0.3, total_s=0.3)
CAP = 100
HEAD = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n"


class Service:
    """Answers each call with the next of its parts, waiting between them, and keeps the calls."""

    def __init__(self) -> None:
        self.calls: list[str] = []
        self.parts: list[str] = []
        self.waits_s = 0.0

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self.calls.append((await reader.read(4096)).decode())
        for part in self.parts:
            writer.write(part.encode())
            await writer.drain()
            await asyncio.sleep(self.waits_s)
        writer.close()


@pytest.fixture
def service() -> Service:
    return Service()


@pytest.fixture
async def port(service: Service) -> AsyncIterator[int]:
    server = await asyncio.start_server(service.serve, "127.0.0.1", 0)
    yield server.sockets[0].getsockname()[1]
    server.close()


@pytest.fixture
async def http() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient() as client:
        yield client


def prepared(port: int, **variables: JsonValue) -> Prepared:
    return Prepared(
        url=f"http://127.0.0.1:{port}/graphql",
        headers={},
        body={"query": "mutation { keep }", "variables": variables},
        timeouts=SHORT,
    )


async def ask(http: httpx.AsyncClient, port: int) -> Sent:
    return await send(http, build(http, prepared(port)), SHORT, CAP)


async def test_a_call_that_never_left_says_it_was_not_sent(http: httpx.AsyncClient) -> None:
    with pytest.raises(Refused, match="the call was not sent") as refused:
        await ask(http, 1)
    assert refused.value.refusal is Refusal.UNREACHABLE


@pytest.mark.parametrize("waits_s", [0, 1])
async def test_a_call_that_was_not_answered_says_it_may_have_run(
    http: httpx.AsyncClient, service: Service, port: int, waits_s: float
) -> None:
    service.parts, service.waits_s = [""], waits_s
    with pytest.raises(Refused, match="it may or may not have been carried out") as refused:
        await ask(http, port)
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert "mutation { keep }" in service.calls[0]


@pytest.mark.parametrize("given", ["half an emoji \ud83d", float("nan")])
def test_a_value_json_cannot_hold_refuses_the_call(
    http: httpx.AsyncClient, given: JsonValue
) -> None:
    with pytest.raises(Refused, match="the call cannot be written"):
        build(http, prepared(1, given=given))


def test_the_sign_in_is_applied_last_and_wins_a_name(http: httpx.AsyncClient) -> None:
    request = build(http, prepared(1))
    apply(request, Attachment(headers={"User-Agent": "signed"}, query={"key": "k"}))
    assert (request.headers["user-agent"], request.url.query) == ("signed", b"key=k")


async def test_no_cookie_of_one_call_goes_with_the_next(
    http: httpx.AsyncClient, service: Service, port: int
) -> None:
    service.parts = [f"{HEAD}Set-Cookie: user=ann\r\nContent-Length: 2\r\n\r\n{{}}"]
    await ask(http, port)
    await ask(http, port)
    assert "user=ann" not in service.calls[1]


async def test_an_answer_as_long_as_the_cap_is_whole(
    http: httpx.AsyncClient, service: Service, port: int
) -> None:
    service.parts = [f"{HEAD}Content-Length: {CAP}\r\n\r\n{'x' * CAP}"]
    sent = await ask(http, port)
    assert (sent.ended, len(sent.raw)) == ("closed", CAP)


async def test_a_longer_one_is_cut_at_the_cap(
    http: httpx.AsyncClient, service: Service, port: int
) -> None:
    service.parts = [f"{HEAD}Content-Length: {CAP * 3}\r\n\r\n{'x' * CAP * 3}"]
    sent = await ask(http, port)
    assert (sent.ended, len(sent.raw)) == ("cap", CAP)


@pytest.mark.parametrize(("waits_s", "ended"), [(0, "dropped"), (1, "deadline")])
async def test_an_answer_that_breaks_off_keeps_what_arrived(
    http: httpx.AsyncClient, service: Service, port: int, waits_s: float, ended: str
) -> None:
    service.parts, service.waits_s = [f"{HEAD}Content-Length: 20\r\n\r\nhalf"], waits_s
    sent = await ask(http, port)
    assert (sent.ended, sent.raw) == (ended, b"half")


async def test_an_answer_under_a_wrong_encoding_is_cut_not_a_crash(
    http: httpx.AsyncClient, service: Service, port: int
) -> None:
    service.parts = [f"{HEAD}Content-Encoding: gzip\r\nContent-Length: 2\r\n\r\n{{}}"]
    sent = await ask(http, port)
    assert (sent.ended, sent.raw) == ("dropped", b"")
