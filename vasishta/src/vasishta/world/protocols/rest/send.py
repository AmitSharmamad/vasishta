"""The wire: the body written as its Content-Type says, the attachment applied last, one send."""

import asyncio
import json
import time
from dataclasses import dataclass
from typing import Literal

import httpx
from pydantic import JsonValue

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.rest.call import Body, Query
from vasishta.world.protocols.rest.checks import Prepared
from vasishta.world.security.api.calling import Attachment

Ended = Literal["closed", "deadline", "cap", "dropped"]

FORM = "application/x-www-form-urlencoded"
MULTIPART = "multipart/form-data"


@dataclass(frozen=True)
class Sent:
    response: httpx.Response
    raw: bytes
    ended: Ended
    elapsed_ms: int


def kind(headers: dict[str, str]) -> str:
    declared = next((v for k, v in headers.items() if k.lower() == "content-type"), "")
    return declared.partition(";")[0].strip().lower()


def fields(body: Body | None) -> dict[str, JsonValue]:
    if not isinstance(body, dict):
        raise Refused(Refusal.MALFORMED_CALL, "a form body is an object of fields")
    return body


def parts(body: Body | None) -> list[tuple[str, tuple[None, str]]]:
    """Multipart as text parts, a list one part per item; no part is ever a file's bytes."""
    return [
        (name, (None, item if isinstance(item, str) else json.dumps(item)))
        for name, value in fields(body).items()
        for item in (value if isinstance(value, list) else [value])
    ]


def plain(http: httpx.AsyncClient, prepared: Prepared, declared: str) -> httpx.Request:
    """JSON by default and for any json type; a body under any other type has no form to take."""
    method, url, headers = prepared.method, prepared.url, prepared.headers
    if prepared.body is None:
        return http.build_request(method, url, headers=headers)
    if not declared or "json" in declared:
        return http.build_request(method, url, headers=headers, json=prepared.body)
    message = f"a body cannot be written as {declared}; it goes as JSON, form fields or multipart"
    raise Refused(Refusal.MALFORMED_CALL, message)


def build(http: httpx.AsyncClient, prepared: Prepared) -> httpx.Request:
    """The request the client would send, so its own defaults ride along."""
    declared = kind(prepared.headers)
    method, url, headers = prepared.method, prepared.url, prepared.headers
    if declared == MULTIPART:
        without = {k: v for k, v in headers.items() if k.lower() != "content-type"}
        return http.build_request(method, url, headers=without, files=parts(prepared.body))
    if declared == FORM:
        return http.build_request(method, url, headers=headers, data=fields(prepared.body))
    return plain(http, prepared, declared)


def apply(request: httpx.Request, query: Query, attachment: Attachment) -> None:
    """The call's query, then the attachment's headers and query; the attachment wins a name."""
    request.url = request.url.copy_merge_params({**query, **attachment.query})
    for name, value in attachment.headers.items():
        request.headers[name] = value


async def collect(response: httpx.Response, deadline: float, cap: int) -> tuple[bytes, Ended]:
    """The body as it streams, until the server closes it, the deadline passes, or the cap."""
    chunks: list[bytes] = []
    got = 0
    ended: Ended = "cap"
    stream = response.aiter_bytes()
    try:
        while got < cap:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                ended = "deadline"
                break
            try:
                chunk = await asyncio.wait_for(anext(stream), remaining)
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
    try:
        response = await asyncio.wait_for(http.send(request, stream=True), timeouts.total_s)
    except TimeoutError as error:
        raise Refused(Refusal.UNREACHABLE, "no answer within the call's deadline") from error
    except httpx.TransportError as error:
        raise Refused(Refusal.UNREACHABLE, type(error).__name__) from error
    raw, ended = await collect(response, deadline, cap)
    return Sent(response, raw, ended, round((time.perf_counter() - started) * 1000))
