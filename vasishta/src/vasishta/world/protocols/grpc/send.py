"""The wire: Google's own client makes the call, and what it was given comes back as it came."""

import asyncio
import time
from contextlib import suppress
from dataclasses import dataclass
from urllib.parse import urlsplit

import grpc

from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.grpc.checks import Metadata, Prepared

PORTS = {"https": 443, "http": 80}


@dataclass(frozen=True)
class Sent:
    """What came back, by the parts the specification names; every call ends with a status."""

    headers: Metadata
    replies: list[bytes]
    trailers: Metadata
    status: grpc.StatusCode
    reason: str
    elapsed_ms: int


def opened(url: str, cap: int) -> grpc.Channel:
    """A connection to the url's host by name and port, encrypted unless the url is http."""
    parts = urlsplit(url)
    host = parts.hostname or ""
    named = f"[{host}]" if ":" in host else host
    target = f"dns:///{named}:{parts.port or PORTS[parts.scheme]}"
    options = (("grpc.max_receive_message_length", cap),)
    if parts.scheme == "http":
        return grpc.insecure_channel(target, options=options)
    return grpc.secure_channel(target, grpc.ssl_channel_credentials(), options=options)


def called(
    wire: grpc.Channel, prepared: Prepared, metadata: Metadata, limit_s: float, cap: int
) -> Sent:
    """Every kind of method is the same on the wire: messages out, then replies in.

    How the call ended is its status; at the cap it is cancelled, as a client may.
    """
    started = time.perf_counter()
    start: grpc.StreamStreamMultiCallable[bytes, bytes] = wire.stream_stream(prepared.path)
    call = start(iter(prepared.messages), timeout=limit_s, metadata=tuple(metadata))
    replies: list[bytes] = []
    left = cap
    with suppress(grpc.RpcError):
        for reply in call:
            replies.append(reply)
            left -= len(reply)
            if left <= 0:
                call.cancel()
                break
    return Sent(
        headers=[*call.initial_metadata()],
        replies=replies,
        trailers=[*call.trailing_metadata()],
        status=call.code(),
        reason=call.details() or "",
        elapsed_ms=round((time.perf_counter() - started) * 1000),
    )


async def send(prepared: Prepared, headers: dict[str, str], timeouts: Timeouts, cap: int) -> Sent:
    """The call, with the credential's headers in place of its own of those names.

    Closing the wire ends it, so that a caller who stops waiting stops the service too.
    """
    own = [(name, value) for name, value in prepared.headers if name not in headers]
    metadata = [*own, *headers.items()]
    wire = opened(prepared.url, cap)
    try:
        # In a thread, since Google's asyncio client loses the status of a service that ends a call
        # before it has read it all: grpc/grpc issue 36066.
        return await asyncio.to_thread(called, wire, prepared, metadata, timeouts.total_s, cap)
    finally:
        wire.close()
