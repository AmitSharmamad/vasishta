"""The wire: the request with its sign-in, sent once, its answer read until it ends."""

import asyncio
import time
from dataclasses import dataclass, field
from typing import Literal

import httpx

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.security.api.calling import Attachment, Request

Ended = Literal["closed", "deadline", "cap", "dropped"]

#: What is known of a request whose answer never came.
UNSURE = "it may or may not have been carried out"


@dataclass(frozen=True)
class Sent:
    status: int
    #: The answer's declared type, without its parameters.
    kind: str
    raw: bytes = field(repr=False)
    ended: Ended = "closed"
    elapsed_ms: int = 0


def built(http: httpx.AsyncClient, request: Request, attachment: Attachment) -> httpx.Request:
    """The request the client would send, the sign-in applied last so that its headers win."""
    url = httpx.URL(request.url).copy_merge_params(attachment.query)
    headers = {**request.headers, **attachment.headers}
    return http.build_request(request.method, url, headers=headers, content=request.body)


async def collect(response: httpx.Response, total_s: float, cap: int) -> tuple[bytes, Ended]:
    """The answer as it streams, kept up to the cap, until it ends or the deadline."""
    chunks: list[bytes] = []
    got = 0
    ended: Ended = "closed"
    try:
        async with asyncio.timeout(total_s):
            async for chunk in response.aiter_bytes():
                chunks.append(chunk)
                got += len(chunk)
                if got >= cap:
                    ended = "cap"
                    break
    except TimeoutError:
        ended = "deadline"
    except (httpx.TransportError, httpx.DecodingError):
        ended = "dropped"
    finally:
        await response.aclose()
    return b"".join(chunks)[:cap], ended


async def send(
    http: httpx.AsyncClient,
    request: Request,
    attachment: Attachment,
    timeouts: Timeouts,
    cap: int,
) -> Sent:
    """The request goes once; with no answer by the deadline, nothing is known of it."""
    started = time.perf_counter()
    made = built(http, request, attachment)
    waits = httpx.Timeout(timeouts.read_s, connect=timeouts.connect_s)
    made.extensions["timeout"] = waits.as_dict()
    try:
        async with asyncio.timeout(timeouts.total_s):
            response = await http.send(made, stream=True)
    except TimeoutError:
        message = f"no answer within the call's deadline; {UNSURE}"
        raise Refused(Refusal.UNREACHABLE, message) from None
    except httpx.TransportError as error:
        message = f"no answer from the service ({type(error).__name__}); {UNSURE}"
        raise Refused(Refusal.UNREACHABLE, message) from None
    left = timeouts.total_s - (time.perf_counter() - started)
    raw, ended = await collect(response, left, cap)
    kind = response.headers.get("content-type", "").partition(";")[0].strip().lower()
    elapsed = round((time.perf_counter() - started) * 1000)
    return Sent(response.status_code, kind, raw, ended, elapsed)
