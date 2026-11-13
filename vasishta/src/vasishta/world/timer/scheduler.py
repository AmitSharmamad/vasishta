"""Each live timer is a job on the server's loop; the library calls fire when the line matches."""

from datetime import UTC, datetime
from uuid import UUID

from apscheduler.triggers.base import BaseTrigger
from cronsim import CronSim

from vasishta.host import Connections, Host
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.timer.timer import Timer


class Cron(BaseTrigger):
    """A cron line as the job's trigger, its weekdays counted as cron counts them."""

    def __init__(self, line: str) -> None:
        self.line = line

    def get_next_fire_time(self, previous_fire_time: datetime | None, now: datetime) -> datetime:
        return next(CronSim(self.line, previous_fire_time or now))


async def fire(host: Host, connections: Connections, timer_id: UUID) -> None:
    """One fire as an event, then its outcome; a minute that already fired is skipped."""
    at = datetime.now(UTC).replace(second=0, microsecond=0).isoformat()
    async with connections() as connection:
        timer = await Timer.by_id(connection, timer_id)
        event = await Event.tick(connection, timer.id, {"label": timer.label, "at": at}, at)
        if event is not None:
            await timer.config.outcome.run(host, connection, event)


def disarm(host: Host, timer: Timer) -> None:
    host.scheduler.remove_job(str(timer.id))


def arm(host: Host, connections: Connections, timer: Timer) -> None:
    """The row's job, replacing the one it had; coalesced, so a late loop fires it once."""
    if host.scheduler.get_job(str(timer.id)) is not None:
        disarm(host, timer)
    host.scheduler.add_job(
        fire,
        Cron(timer.config.cron),
        args=[host, connections, timer.id],
        id=str(timer.id),
        coalesce=True,
    )


async def armed(host: Host, connections: Connections) -> None:
    """At boot: every live row becomes a job; a fire missed while down is not made up."""
    async with connections() as connection:
        for timer in await Timer.live(connection):
            arm(host, connections, timer)
