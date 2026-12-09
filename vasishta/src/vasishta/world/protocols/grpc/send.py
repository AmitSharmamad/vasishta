"""The wire: one connection, the messages sent once, the replies read until they end."""

import asyncio
import time
from dataclasses import dataclass, field
from typing import Literal
from urllib.parse import urlsplit

import grpc
from grpc import aio

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.grpc.checks import Prepared

Ended = Literal["closed", "deadline", "cap", "dropped"]
Streamed = aio.StreamStreamCall[bytes, bytes]

PORTS = {"https": 443, "http": 80}
#: The statuses that say the replies were cut, not that the service ended them.
CUT: dict[grpc.StatusCode, Ended] = {
    grpc.StatusCode.DEADLINE_EXCEEDED: "deadline",
    grpc.StatusCode.UNAVAILABLE: "dropped",
}


@dataclass(frozen=True)
class Sent:
    replies: list[bytes]
    ended: Ended
    elapsed_ms: int
    #: None when the call was cut before the service gave one.
    status: grpc.StatusCode | None = None
    reason: str = ""
    headers: list[tuple[str, str | bytes]] = field(default_factory=list)


def opened(url: str, cap: int) -> aio.Channel:
    """A connection to the url's host by name and port, encrypted unless the url is http."""
    parts = urlsplit(url)
    host = parts.hostname or ""
    named = f"[{host}]" if ":" in host else host
    target = f"dns:///{named}:{parts.port or PORTS[parts.scheme]}"
    options = (("grpc.max_receive_message_length", cap), ("grpc.enable_retries", 0))
    if parts.scheme == "http":
        return aio.insecure_channel(target, options=options)
    return aio.secure_channel(target, grpc.ssl_channel_credentials(), options=options)


async def collect(call: Streamed, read_s: float, cap: int) -> tuple[list[bytes], Ended]:
    """The replies as they arrive, until the service ends them, a wait runs out, or the cap."""
    replies: list[bytes] = []
    got = 0
    ended: Ended = "cap"
    while got < cap:
        try:
            reply = await asyncio.wait_for(call.read(), read_s)
        except TimeoutError:
            ended = "deadline"
            break
        except aio.AioRpcError as error:
            ended = CUT.get(error.code(), "closed")
            break
        if not isinstance(reply, bytes):
            ended = "closed"
            break
        replies.append(reply)
        got += len(reply)
    return replies, ended


async def send(prepared: Prepared, headers: dict[str, str], timeouts: Timeouts, cap: int) -> Sent:
    """Every kind of method is the same on the wire: messages out, then replies in.

    The credential's headers are merged last, so the call's own never stand beside them.
    """
    started = time.perf_counter()
    metadata = tuple({**prepared.headers, **headers}.items())
    async with opened(prepared.url, cap) as wire:
        try:
            await asyncio.wait_for(wire.channel_ready(), timeouts.connect_s)
        except TimeoutError as error:
            message = f"no connection within {timeouts.connect_s:g} s"
            raise Refused(Refusal.UNREACHABLE, message) from error
        start: aio.StreamStreamMultiCallable[bytes, bytes] = wire.stream_stream(prepared.path)
        call = start(iter(prepared.messages), timeout=timeouts.total_s, metadata=metadata)
        replies, ended = await collect(call, timeouts.read_s, cap)
        elapsed_ms = round((time.perf_counter() - started) * 1000)
        if ended in {"cap", "deadline"}:
            call.cancel()
            if not replies:
                raise Refused(Refusal.UNREACHABLE, "no answer within the call's deadline")
            return Sent(replies, ended, elapsed_ms)
        reason = await call.details() or ""
        if ended == "dropped" and not replies:
            raise Refused(Refusal.UNREACHABLE, reason)
        given = [*await call.initial_metadata(), *await call.trailing_metadata()]
        return Sent(replies, ended, elapsed_ms, await call.code(), reason, given)
