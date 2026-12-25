"""The wire: one POST of JSON, its answer read until it ends, the deadline passes, or the cap."""

import asyncio
import time
from dataclasses import dataclass
from typing import Literal

import httpx

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.graphql.checks import Prepared
from vasishta.world.security.api.calling import Attachment

Ended = Literal["closed", "deadline", "cap", "dropped"]

#: What fails before the call has left: the service never saw it.
UNSENT = (
    httpx.ConnectError,
    httpx.ConnectTimeout,
    httpx.PoolTimeout,
    httpx.ProxyError,
    httpx.LocalProtocolError,
)
#: What is known of a call whose answer never came.
UNSURE = "it may or may not have been carried out"


@dataclass(frozen=True)
class Sent:
    response: httpx.Response
    raw: bytes
    ended: Ended
    elapsed_ms: int


def build(http: httpx.AsyncClient, prepared: Prepared) -> httpx.Request:
    """The call under the client's own headers, but not its cookies: they are another call's."""
    headers = httpx.Headers(http.headers)
    try:
        headers.update(prepared.headers)
        return httpx.Request("POST", prepared.url, headers=headers, json=prepared.body)
    except ValueError as error:
        raise Refused(Refusal.MALFORMED_CALL, f"the call cannot be written: {error}") from error


def apply(request: httpx.Request, attachment: Attachment) -> None:
    """The sign-in, applied last, so that its headers and its query win a name."""
    request.url = request.url.copy_merge_params(attachment.query)
    for name, value in attachment.headers.items():
        request.headers[name] = value


async def answered(
    http: httpx.AsyncClient, request: httpx.Request, total_s: float
) -> httpx.Response:
    """The answer's head; a call that never left and one left unanswered refuse apart."""
    try:
        return await asyncio.wait_for(http.send(request, stream=True), total_s)
    except UNSENT as error:
        message = f"the call was not sent: {type(error).__name__}"
        raise Refused(Refusal.UNREACHABLE, message) from error
    except (TimeoutError, httpx.TransportError) as error:
        message = f"the call was sent and no answer came; {UNSURE}"
        raise Refused(Refusal.UNREACHABLE, message) from error


async def collect(response: httpx.Response, deadline: float, cap: int) -> tuple[bytes, Ended]:
    """The body as it streams, until the server closes it, the deadline passes, or the cap."""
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
            except httpx.RequestError:
                ended = "dropped"
                break
            chunks.append(chunk)
            got += len(chunk)
    finally:
        await response.aclose()
    return b"".join(chunks)[:cap], ended


async def send(
    http: httpx.AsyncClient, request: httpx.Request, timeouts: Timeouts, cap: int
) -> Sent:
    started = time.perf_counter()
    deadline = time.monotonic() + timeouts.total_s
    request.extensions["timeout"] = httpx.Timeout(
        connect=timeouts.connect_s,
        read=timeouts.read_s,
        write=timeouts.read_s,
        pool=timeouts.connect_s,
    ).as_dict()
    response = await answered(http, request, timeouts.total_s)
    raw, ended = await collect(response, deadline, cap)
    return Sent(response, raw, ended, round((time.perf_counter() - started) * 1000))
