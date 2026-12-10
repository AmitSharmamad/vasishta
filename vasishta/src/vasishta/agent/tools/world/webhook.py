"""Webhook: listen to a service's events; what arrives is written and its outcome runs."""

import asyncio
from functools import partial
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.agent.tools.world.rest import rest
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.outcome import check
from vasishta.world.protocols.webhook.call import WebhookCall
from vasishta.world.protocols.webhook.register import register
from vasishta.world.protocols.webhook.webhook import Webhook
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "webhook"
DESCRIPTION = (
    "Listen to an installed service's events. Say what each one does: "
    "notify the user with a message, run your code on it with the event as JSON in $EVENT, or "
    "bring it back to this chat with the context you write, where you handle it. "
    "For a service that creates webhooks through its API, pass its create call "
    "from its documentation; our address and the signing secret are placed in it on the "
    "server and never reach you. Asks the user first."
)


def never(call: BaseModel) -> bool:
    return not isinstance(call, WebhookCall)


def always(call: BaseModel) -> bool:
    return isinstance(call, WebhookCall)


TRAITS = Traits(
    reads=never, sends_out=True, untrusted=True, confirms=always, cites=True, wakes=True
)


#: How often the call looks at the row while it waits for the vendor's handshake.
TICK_S = 0.5


class Listening(BaseModel):
    """What the agent is told back: the row as it stands, never its secret."""

    model_config = {"frozen": True}

    id: UUID
    service: str
    label: str
    state: str
    outcome: str


async def proven[Row](host: Host, connection: AsyncConnection[Row], kept: Webhook) -> Webhook:
    """The row once the vendor's handshake set it live, or as it stands when none came in time.

    The row is committed first: the handshake lands on another connection and must find it.
    """
    waited = 0.0
    while kept.state == "pending_handshake" and waited < host.config.handshake_wait_s:
        if waited == 0.0:
            await connection.commit()
        await asyncio.sleep(TICK_S)
        waited += TICK_S
        kept = await Webhook.get(connection, kept.id)
    return kept


async def webhook[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID,
    call: WebhookCall,
    *,
    chat: str | None = None,
) -> Listening:
    """The service and its webhook row, kept with the chat it was set up in; then the protocol."""
    check(call.outcome, chat)
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "webhook")
    sender = partial(rest, host, connection, user_id)
    row = await register(host, user_id, service.id, call, auth, sender)
    placed = row.model_copy(update={"config": row.config.model_copy(update={"chat": chat})})
    kept = await proven(host, connection, await placed.write(connection))
    # A webhook is listening only once the vendor's handshake has landed; the row stays, pending,
    # for one that comes late, and the user's page shows it as it is.
    if kept.state == "pending_handshake":
        message = (
            f"no handshake from {service.name} within {host.config.handshake_wait_s:g} s; "
            f"{kept.label} stays pending until one arrives"
        )
        raise Refused(Refusal.NOT_LIVE, message)
    return Listening(
        id=kept.id,
        service=service.name,
        label=kept.label,
        state=kept.state,
        outcome=call.outcome.kind,
    )
