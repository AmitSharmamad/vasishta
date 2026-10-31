"""What happens when an event arrives: a message to the user, or the webhook's own code."""

import json
from typing import Annotated, Literal

from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.webhook.event import Event, Mode
from vasishta.world.protocols.webhook.notification import Notification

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


Outcome = Annotated[Notify | Action, Field(discriminator="kind")]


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
