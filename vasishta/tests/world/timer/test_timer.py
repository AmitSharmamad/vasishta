"""The timer row: written and revised with its words' vector, found by id or by meaning, removed."""

from uuid import uuid4

import pytest

from tests.conftest import Connection
from tests.world.fakes import vector
from vasishta.agent.http.users import USER
from vasishta.pointers import short, shown
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.protocols.webhook.outcome import Action, Notify
from vasishta.world.timer.timer import Timer, TimerConfig, words

DAILY = TimerConfig(cron="0 9 * * *", outcome=Notify(message="stand-up in ten minutes"))
NIGHTLY = TimerConfig(
    cron="0 2 * * *", outcome=Action(code="print('{\"done\": true}')", mode="auto")
)


async def kept(connection: Connection, label: str, config: TimerConfig) -> Timer:
    return await Timer.write(connection, USER, label, config, vector(words(label, config.outcome)))


def test_the_words_are_the_label_and_what_the_fire_says_or_runs() -> None:
    assert words("standup", DAILY.outcome) == "standup\nstand-up in ten minutes"
    assert words("cleanup", NIGHTLY.outcome).startswith("cleanup\nprint(")


async def test_written_and_read_back_by_the_short_id(connection: Connection) -> None:
    timer = await kept(connection, "standup", DAILY)
    assert timer.state == "live"
    found = await Timer.get(connection, USER, short(timer.id))
    assert found.id == timer.id
    assert found.config == DAILY
    assert found.kept().model_dump(mode="json")["id"] == shown("timer", timer.id)
    assert (await Timer.by_id(connection, timer.id)).label == "standup"


async def test_an_unknown_id_or_another_users_refuses(connection: Connection) -> None:
    timer = await kept(connection, "standup", DAILY)
    for user_id, prefix in ((USER, "0" * 12), (uuid4(), short(timer.id))):
        with pytest.raises(Refused) as refused:
            await Timer.get(connection, user_id, prefix)
        assert refused.value.refusal is Refusal.MALFORMED_CALL


async def test_one_label_per_user(connection: Connection) -> None:
    await kept(connection, "standup", DAILY)
    with pytest.raises(Exception, match="timers_user_id_label_key"):
        await kept(connection, "standup", NIGHTLY)


async def test_revised_in_place(connection: Connection) -> None:
    timer = await kept(connection, "standup", DAILY)
    revised = await timer.revise(
        connection, "cleanup", NIGHTLY, vector(words("cleanup", NIGHTLY.outcome))
    )
    assert revised.id == timer.id
    assert revised.label == "cleanup"
    assert revised.config == NIGHTLY
    assert [t.label for t in await Timer.live(connection)] == ["cleanup"]


async def test_nearest_by_meaning_and_listed_by_label(connection: Connection) -> None:
    await kept(connection, "standup", DAILY)
    await kept(connection, "cleanup", NIGHTLY)
    nearest = await Timer.nearest(connection, USER, vector("stand-up in ten minutes"), 2)
    assert [t.label for t in nearest] == ["standup", "cleanup"]
    assert nearest[0].similarity is not None
    assert nearest[0].found().similarity == nearest[0].similarity
    listed = await Timer.listed(connection, USER, "", 0, 10)
    assert [t.label for t in listed] == ["cleanup", "standup"]
    assert listed[0].similarity is None
    assert [t.label for t in await Timer.listed(connection, USER, "stand", 0, 10)] == ["standup"]
    assert await Timer.listed(connection, uuid4(), "", 0, 10) == []


async def test_stopped_and_removed_with_its_fires(connection: Connection) -> None:
    timer = await kept(connection, "standup", DAILY)
    stopped = await timer.stop(connection)
    assert stopped.state == "stopped"
    assert await Timer.live(connection) == []
    event = await Event.tick(connection, timer.id, {"label": "standup", "at": "t"}, "t")
    assert event is not None
    assert event.timer_id == timer.id
    assert event.webhook_id is None
    assert [e.id for e in await Event.for_timer(connection, timer.id)] == [event.id]
    await timer.remove(connection)
    assert await Event.for_timer(connection, timer.id) == []
    with pytest.raises(Refused):
        await Timer.get(connection, USER, short(timer.id))
