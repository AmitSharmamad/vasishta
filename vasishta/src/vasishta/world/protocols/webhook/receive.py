"""Taking a vendor's request: check it came from the vendor, answer a handshake, write the event."""

import hashlib
import json

from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.protocols.webhook.webhook import Webhook
from vasishta.world.security.auth import Auth
from vasishta.world.security.webhook.ed25519 import Ed25519
from vasishta.world.security.webhook.handshake import ACCEPTED
from vasishta.world.security.webhook.hmac import Hmac
from vasishta.world.security.webhook.signing import Signing
from vasishta.world.security.webhook.token import Token


class Reply(BaseModel):
    """What the vendor gets back, and the event to go on with when there is one."""

    model_config = {"frozen": True}

    status: int
    body: dict[str, object] = Field(default_factory=dict)
    event: Event | None = None


async def verify[Row](
    host: Host, connection: AsyncConnection[Row], token: str, headers: dict[str, str], body: bytes
) -> tuple[Webhook, Hmac | Ed25519 | Token]:
    """The webhook this request is for, once its scheme has checked the request is the vendor's."""
    webhook = await Webhook.by_token(connection, token)
    scheme = (await Auth.for_service(connection, webhook.service_id, "webhook")).signing()
    scheme.verify(webhook.reveal(host.encryption), headers, body, host.now())
    return webhook, scheme


def payload_of(body: bytes) -> dict[str, object]:
    try:
        loaded = json.loads(body)
    except ValueError as error:
        raise Refused(Refusal.PAYLOAD_INVALID, "the body is not JSON") from error
    if not isinstance(loaded, dict):
        raise Refused(Refusal.PAYLOAD_INVALID, "the body is not a JSON object")
    return loaded


def dedupe_key(scheme: Signing, headers: dict[str, str], payload: dict[str, object]) -> str:
    """The vendor's own id for the event, else the body itself, in one form."""
    found = scheme.event_id(headers)
    if found is not None:
        return found
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


async def live[Row](connection: AsyncConnection[Row], webhook: Webhook) -> Webhook:
    """A webhook waiting for its handshake is live once a verified request has arrived."""
    return await webhook.live(connection) if webhook.state == "pending_handshake" else webhook


async def receive[Row](
    host: Host, connection: AsyncConnection[Row], token: str, headers: dict[str, str], body: bytes
) -> Reply:
    """The reply to one request: a handshake answered, an event written, a repeat acknowledged."""
    webhook, scheme = await verify(host, connection, token, headers, body)
    payload = payload_of(body)
    kind = scheme.event_type(headers, payload)
    webhook = await live(connection, webhook)
    answer = scheme.handshake.answer(kind, payload)
    if answer is not None:
        return Reply(status=scheme.handshake.status, body=answer)
    key = dedupe_key(scheme, headers, payload)
    event = await Event.write(connection, webhook.id, kind, payload, key)
    return Reply(status=202, body=ACCEPTED, event=event)
