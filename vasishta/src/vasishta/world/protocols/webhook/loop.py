"""What an event does once it is written: its webhook's outcome runs, and the event ends."""

from psycopg import AsyncConnection

from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.protocols.webhook.webhook import Webhook


async def loop[Row](host: Host, connection: AsyncConnection[Row], event: Event) -> Event:
    if event.webhook_id is None:
        raise Refused(Refusal.MALFORMED_CALL, "a tick is a timer's fire, not a webhook's event")
    webhook = await Webhook.get(connection, event.webhook_id)
    return await webhook.config.outcome.run(host, connection, event)
