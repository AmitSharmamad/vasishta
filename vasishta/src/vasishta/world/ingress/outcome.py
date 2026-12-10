"""What happens when an event arrives: a message to the user, code, or a new chat."""

import json
from typing import Annotated, Literal

from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.event import Event, Mode
from vasishta.world.ingress.notification import Notification

SAYS = 'the last printed line must be one of {"done": true}, {"notify": text}'


class Notify(BaseModel):
    model_config = {"frozen": True}

    kind: Literal["notify"] = "notify"
    message: str

    async def run[Row](self, host: Host, connection: AsyncConnection[Row], event: Event) -> Event:
        await Notification.write(connection, event.id, self.message)
        return await event.done(connection)


class Action(BaseModel):
    model_config = {"frozen": True}

    kind: Literal["action"] = "action"
    code: str
    mode: Mode

    async def run[Row](self, host: Host, connection: AsyncConnection[Row], event: Event) -> Event:
        """The code runs once on the event; its last printed line says what follows."""
        try:
            following = printed(await host.run(host.config, self.code, event))
        except Refused as refused:
            return await event.failed(connection, refused.message)
        if following is None:
            return await event.done(connection)
        return await following.run(host, connection, event)


class Agent(BaseModel):
    model_config = {"frozen": True}

    kind: Literal["agent"] = "agent"
    context: str = Field(
        min_length=1,
        description="What to do with each event when it arrives in this chat, and all it needs "
        "to know then, for this chat may have moved on by the time it comes.",
    )

    async def run[Row](self, host: Host, connection: AsyncConnection[Row], event: Event) -> Event:
        """The event handed to the chat it reports to; it ends when that chat's turn does."""
        host.events.put_nowait(event)
        return event


Outcome = Annotated[Notify | Action | Agent, Field(discriminator="kind")]


def check(outcome: Outcome, chat: str | None) -> None:
    """An agent outcome reports to the chat it is set up in; one set up outside a chat refuses."""
    if isinstance(outcome, Agent) and chat is None:
        message = "an agent outcome reports to the chat it is set up in; set it up from a chat"
        raise Refused(Refusal.NOT_ALLOWED, message)


def printed(stdout: str) -> Notify | None:
    """What the code's last printed line asks for next; none when it said done."""
    lines = [line for line in stdout.splitlines() if line.strip()]
    try:
        line = json.loads(lines[-1]) if lines else None
    except ValueError as error:
        raise Refused(Refusal.PAYLOAD_INVALID, SAYS) from error
    if not isinstance(line, dict) or len(line) != 1:
        raise Refused(Refusal.PAYLOAD_INVALID, SAYS)
    key, value = next(iter(line.items()))
    if key == "done":
        return None
    if key == "notify" and isinstance(value, str):
        return Notify(message=value)
    raise Refused(Refusal.PAYLOAD_INVALID, SAYS)
