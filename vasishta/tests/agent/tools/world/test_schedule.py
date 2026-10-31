"""The three timer tools: schedule makes and changes, scheduled finds, unschedule removes."""

import pytest
from pydantic import ValidationError

from tests.conftest import Connection
from tests.world.fakes import Embedder, Outcomes, host_for
from vasishta.agent.http.users import USER
from vasishta.agent.tools.world.schedule import always, never, schedule
from vasishta.agent.tools.world.scheduled import scheduled
from vasishta.agent.tools.world.unschedule import unschedule
from vasishta.host import Host
from vasishta.pointers import shown
from vasishta.world.core.refusals import Refused
from vasishta.world.protocols.webhook.outcome import Notify
from vasishta.world.security.encryption import Encryption
from vasishta.world.timer.call import ScheduleCall, ScheduledCall, UnscheduleCall
from vasishta.world.timer.timer import Timer


@pytest.fixture
def host(encryption: Encryption) -> Host:
    return host_for(Embedder().app, encryption, Outcomes())


def call(**parts: object) -> ScheduleCall:
    given = {
        "label": "standup",
        "cron": "0 9 * * 1-5",
        "outcome": {"kind": "notify", "message": "go"},
    }
    return ScheduleCall.model_validate({**given, **parts})


def test_a_cron_line_that_does_not_parse_is_refused_at_the_edge() -> None:
    with pytest.raises(ValidationError):
        call(cron="every monday")
    with pytest.raises(ValidationError):
        UnscheduleCall(id="not-hex-at-all")


async def test_schedule_writes_the_row_and_arms_its_job(host: Host, connection: Connection) -> None:
    kept = await schedule(host, connection, USER, call())
    assert kept.label == "standup"
    assert kept.state == "live"
    assert kept.model_dump(mode="json")["id"] == shown("timer", kept.id)
    row = (await Timer.live(connection))[0]
    assert host.scheduler.get_job(str(row.id)) is not None
    assert always(call())
    assert not never(call())


async def test_schedule_with_an_id_changes_that_timer(host: Host, connection: Connection) -> None:
    kept = await schedule(host, connection, USER, call())
    changed = await schedule(
        host, connection, USER, call(id=kept.id, label="daily", cron="0 10 * * *")
    )
    assert changed.id == kept.id
    assert changed.cron == "0 10 * * *"
    assert [t.label for t in await Timer.live(connection)] == ["daily"]
    assert len(host.scheduler.get_jobs()) == 1


async def test_scheduled_lists_all_or_the_nearest(host: Host, connection: Connection) -> None:
    await schedule(host, connection, USER, call())
    await schedule(host, connection, USER, call(label="cleanup", outcome=Notify(message="tidy")))
    everything = await scheduled(host, connection, USER, ScheduledCall())
    assert [f.label for f in everything] == ["cleanup", "standup"]
    assert everything[0].similarity is None
    nearest = await scheduled(host, connection, USER, ScheduledCall(query="tidy", count=1))
    assert [f.label for f in nearest] == ["cleanup"]
    assert nearest[0].similarity is not None


async def test_unschedule_removes_the_row_and_its_job(host: Host, connection: Connection) -> None:
    kept = await schedule(host, connection, USER, call())
    gone = await unschedule(host, connection, USER, UnscheduleCall(id=kept.id))
    assert gone.id == kept.id
    assert await Timer.live(connection) == []
    assert host.scheduler.get_jobs() == []
    with pytest.raises(Refused):
        await unschedule(host, connection, USER, UnscheduleCall(id=kept.id))
