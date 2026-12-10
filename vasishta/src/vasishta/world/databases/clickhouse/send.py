"""The wire: one POST with the statement as its body, its answer read until it ends or the cap."""

import asyncio
import time
from dataclasses import dataclass, replace
from typing import Literal

import httpx

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.clickhouse.checks import Prepared
from vasishta.world.security.api.calling import Attachment

Ended = Literal["closed", "deadline", "cap", "dropped"]

#: The answer's form: a line of names, a line of types, then a line a row, each a JSON list.
FORMAT = "JSONCompactEachRowWithNamesAndTypes"
#: The answer's form where the statement names none of its own; and the answer only once the
#: statement has ended, so that a failure comes with its status and code, never after rows.
SETTINGS = {"default_format": FORMAT, "wait_end_of_query": "1"}
#: The time past the server's own deadline, so that its word on the stop arrives first.
GRACE_S = 2
#: What is known of a call whose answer never came.
UNSURE = "it may or may not have been carried out"


@dataclass(frozen=True)
class Sent:
    #: The answer's form, as ClickHouse names it; none when the statement answers nothing.
    form: str | None = None
    body: bytes = b""
    #: ClickHouse's code for the error the body says, or the HTTP status where another server
    #: answered with an error; none when it answered.
    code: int | None = None
    elapsed_ms: int = 0
    ended: Ended = "closed"


def built(http: httpx.AsyncClient, prepared: Prepared, attachment: Attachment) -> httpx.Request:
    """The statement as the body, the sign-in applied last; the server stops it by itself."""
    timeouts = prepared.timeouts
    params = {**SETTINGS, "max_execution_time": f"{timeouts.total_s:g}"}
    params |= {f"param_{name}": value for name, value in prepared.values.items()}
    url = httpx.URL(prepared.request.url).copy_merge_params(params | attachment.query)
    headers = {**prepared.request.headers, **attachment.headers}
    request = http.build_request(
        prepared.request.method, url, headers=headers, content=prepared.request.body
    )
    request.extensions["timeout"] = httpx.Timeout(
        connect=timeouts.connect_s,
        read=timeouts.total_s + GRACE_S,
        write=timeouts.read_s,
        pool=timeouts.connect_s,
    ).as_dict()
    return request


async def collect(response: httpx.Response, deadline: float, cap: int) -> tuple[bytes, Ended]:
    """The body as it streams, until it ends, the deadline passes, or the cap."""
    chunks: list[bytes] = []
    got = 0
    ended: Ended = "cap"
    stream = response.aiter_bytes()
    try:
        while got <= cap:
            try:
                chunk = await asyncio.wait_for(anext(stream), deadline - time.monotonic())
            except StopAsyncIteration:
                ended = "closed"
                break
            except TimeoutError:
                ended = "deadline"
                break
            except httpx.TransportError:
                ended = "dropped"
                break
            chunks.append(chunk)
            got += len(chunk)
    finally:
        await response.aclose()
    return b"".join(chunks)[:cap], ended


async def answered(
    http: httpx.AsyncClient, request: httpx.Request, total_s: float
) -> httpx.Response:
    """The answer's head, which comes once the statement has ended, whole."""
    try:
        return await asyncio.wait_for(http.send(request, stream=True), total_s)
    except TimeoutError:
        message = f"no answer within the call's deadline; {UNSURE}"
        raise Refused(Refusal.UNREACHABLE, message) from None
    except httpx.TransportError:
        message = (
            "no connection to ClickHouse: nothing answers at that host and port, or it cannot "
            "encrypt"
        )
        raise Refused(Refusal.UNREACHABLE, message) from None


async def send(
    http: httpx.AsyncClient, prepared: Prepared, attachment: Attachment, cap: int
) -> Sent:
    """The statement goes once; a wrong user or password is refused, every other error answered."""
    started = time.perf_counter()
    deadline = time.monotonic() + prepared.timeouts.total_s + GRACE_S
    request = built(http, prepared, attachment)
    response = await answered(http, request, deadline - time.monotonic())
    if response.status_code == httpx.codes.UNAUTHORIZED:
        await response.aclose()
        message = "ClickHouse refused the sign-in: check the user and the password"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message)
    body, ended = await collect(response, deadline, cap)
    code = response.headers.get("X-ClickHouse-Exception-Code")
    failed = response.status_code != httpx.codes.OK
    sent = Sent(
        form=response.headers.get("X-ClickHouse-Format"),
        body=body,
        code=int(code) if code is not None else response.status_code if failed else None,
        ended=ended,
    )
    return replace(sent, elapsed_ms=round((time.perf_counter() - started) * 1000))
