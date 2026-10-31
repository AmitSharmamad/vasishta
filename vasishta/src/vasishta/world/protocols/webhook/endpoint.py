"""The address a vendor posts to, as one ASGI callable the host mounts: no framework."""

import json
from collections.abc import Awaitable, Callable, Mapping
from typing import TypedDict

from psycopg import AsyncConnection

from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.webhook.loop import loop
from vasishta.world.protocols.webhook.receive import Reply, receive


class Scope(TypedDict):
    method: str
    path: str
    headers: list[tuple[bytes, bytes]]


class Message(TypedDict, total=False):
    type: str
    body: bytes
    more_body: bool


Inbound = Callable[[], Awaitable[Message]]
Send = Callable[[Mapping[str, object]], Awaitable[None]]
REFUSED = Reply(status=400, body={"status": "refused"})


async def body_of(inbound: Inbound, cap: int) -> bytes:
    """The whole body, or a refusal once it passes the configured size."""
    body, more = b"", True
    while more:
        message = await inbound()
        body += message.get("body", b"")
        if len(body) > cap:
            raise Refused(Refusal.TOO_LARGE, "the body is over the event size limit")
        more = message.get("more_body", False)
    return body


async def answer(send: Send, reply: Reply) -> None:
    payload = json.dumps(reply.body).encode()
    headers = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(payload)).encode()),
    ]
    await send({"type": "http.response.start", "status": reply.status, "headers": headers})
    await send({"type": "http.response.body", "body": payload})


async def reply[Row](
    host: Host, connection: AsyncConnection[Row], scope: Scope, inbound: Inbound
) -> Reply:
    """The reply for one request: a refusal answers 400 and says no more, oversized answers 413."""
    try:
        body = await body_of(inbound, host.config.event_bytes)
        headers = {name.decode(): value.decode() for name, value in scope["headers"]}
        return await receive(host, connection, scope["path"].rsplit("/", 1)[-1], headers, body)
    except Refused as refused:
        return (
            Reply(status=413, body=REFUSED.body)
            if refused.refusal is Refusal.TOO_LARGE
            else REFUSED
        )


async def endpoint[Row](
    host: Host, connection: AsyncConnection[Row], scope: Scope, inbound: Inbound, send: Send
) -> None:
    """Answer the vendor first, then run the event's outcome."""
    if scope["method"] != "POST":
        await answer(send, Reply(status=405, body=REFUSED.body))
        return
    result = await reply(host, connection, scope, inbound)
    await answer(send, result)
    if result.event is not None:
        await loop(host, connection, result.event)
