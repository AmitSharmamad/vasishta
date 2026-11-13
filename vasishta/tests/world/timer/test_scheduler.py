"""A fire is one event and its outcome; a live row is a job, armed at boot, gone when disarmed."""

from datetime import UTC, datetime

import pytest

from tests.conftest import Connection
from tests.world.fakes import USER, Embedder, Outcomes, Transaction, host_for, vector
from vasishta.host import Host
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.protocols.webhook.notification import Notification
from vasishta.world.protocols.webhook.outcome import Action, Notify
from vasishta.world.security.encryption import Encryption
from vasishta.world.timer.scheduler import Cron, arm, armed, disarm, fire
from vasishta.world.timer.timer import Timer, TimerConfig, words

SAYS_HI = TimerConfig(cron="*/5 * * * *", outcome=Notify(message="hi"))


@pytest.fixture
def outcomes() -> Outcomes:
    return Outcomes()


@pytest.fixture
def host(encryption: Encryption, outcomes: Outcomes) -> Host:
    return host_for(Embedder().app, encryption, outcomes)


async def kept(connection: Connection, label: str, config: TimerConfig) -> Timer:
    return await Timer.write(connection, USER, label, config, vector(words(label, config.outcome)))


async def test_a_fire_is_one_event_and_the_user_is_told(host: Host, connection: Connection) -> None:
    timer = await kept(connection, "hello", SAYS_HI)
    connections = Transaction(connection).connections
    await fire(host, connections, timer.id)
    await fire(host, connections, timer.id)
    events = await Event.for_timer(connection, timer.id)
    assert len(events) == 1
    assert events[0].type == "tick"
    assert events[0].state == "done"
    assert events[0].payload["label"] == "hello"
    told = await Notification.unread(connection, USER)
    assert [n.message for n in told] == ["hi"]


async def test_an_action_runs_with_the_fire(
    host: Host, connection: Connection, outcomes: Outcomes
) -> None:
    code = TimerConfig(cron="0 * * * *", outcome=Action(code="print(1)", mode="auto"))
    timer = await kept(connection, "hourly", code)
    await fire(host, Transaction(connection).connections, timer.id)
    assert len(outcomes.runs) == 1
    assert outcomes.runs[0][0] == "print(1)"
    assert outcomes.runs[0][1].timer_id == timer.id


async def test_live_rows_are_jobs_and_a_disarmed_one_is_not(
    host: Host, connection: Connection
) -> None:
    live = await kept(connection, "hello", SAYS_HI)
    stopped = await (await kept(connection, "gone", SAYS_HI)).stop(connection)
    connections = Transaction(connection).connections
    await armed(host, connections)
    assert host.scheduler.get_job(str(live.id)) is not None
    assert host.scheduler.get_job(str(stopped.id)) is None
    disarm(host, live)
    assert host.scheduler.get_job(str(live.id)) is None
    arm(host, connections, live)
    arm(host, connections, live)
    assert len(host.scheduler.get_jobs()) == 1


def test_weekday_four_is_thursday_as_cron_counts_it() -> None:
    wednesday = datetime(2026, 11, 11, 12, 0, tzinfo=UTC)
    first = Cron("30 19 * * 4").get_next_fire_time(None, wednesday)
    assert first == datetime(2026, 11, 12, 19, 30, tzinfo=UTC)
    assert Cron("30 19 * * 4").get_next_fire_time(first, first) == datetime(
        2026, 11, 19, 19, 30, tzinfo=UTC
    )
