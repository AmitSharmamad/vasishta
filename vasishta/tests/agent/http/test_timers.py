"""The timer routes: listed by label or by meaning, stopped, removed, and the fires read."""

import httpx
import pytest

from tests.conftest import Connection
from tests.world.fakes import (
    USER,
    Embedder,
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    signed_in,
    vector,
)
from vasishta.agent.http.server import application
from vasishta.host import Host
from vasishta.world.ingress.event import Event
from vasishta.world.ingress.outcome import Notify
from vasishta.world.security.encryption import Encryption
from vasishta.world.timer.scheduler import arm
from vasishta.world.timer.timer import Timer, TimerConfig, words

SAYS_HI = TimerConfig(cron="*/5 * * * *", outcome=Notify(message="hi"))


@pytest.fixture
def host(encryption: Encryption) -> Host:
    return host_for(Embedder().app, encryption, Outcomes())


@pytest.fixture
async def client(host: Host, connection: Connection) -> httpx.AsyncClient:
    connections = Transaction(connection).connections
    graph = graph_over(host, connections, Scripted(replies=[]), [])
    app = application(host, connections, graph)
    return await signed_in(app)


async def kept(host: Host, connection: Connection, label: str) -> Timer:
    timer = await Timer.write(
        connection, USER, label, SAYS_HI, vector(words(label, SAYS_HI.outcome))
    )
    arm(host, Transaction(connection).connections, timer)
    return timer


async def test_listed_by_label_and_nearest_a_query(
    client: httpx.AsyncClient, host: Host, connection: Connection
) -> None:
    assert (await client.get("/timers")).json() == []
    await kept(host, connection, "standup")
    await kept(host, connection, "cleanup")
    listed = (await client.get("/timers")).json()
    assert [row["label"] for row in listed] == ["cleanup", "standup"]
    assert "vector" not in listed[0]
    nearest = (await client.get("/timers", params={"query": "standup", "limit": 1})).json()
    assert [row["label"] for row in nearest] == ["standup"]


async def test_stopped_removed_and_the_fires_read(
    client: httpx.AsyncClient, host: Host, connection: Connection
) -> None:
    timer = await kept(host, connection, "standup")
    event = await Event.tick(connection, timer.id, {"label": "standup", "at": "t"}, "t")
    assert event is not None
    fires = (await client.get(f"/timers/{timer.id}/events")).json()
    assert [row["id"] for row in fires] == [str(event.id)]
    stopped = (await client.post(f"/timers/{timer.id}/stop")).json()
    assert stopped["state"] == "stopped"
    assert host.scheduler.get_job(str(timer.id)) is None
    assert (await client.delete(f"/timers/{timer.id}")).json() == {"removed": str(timer.id)}
    assert (await client.get(f"/timers/{timer.id}/events")).status_code == 422


async def test_a_live_timer_removed_fires_no_more(
    client: httpx.AsyncClient, host: Host, connection: Connection
) -> None:
    timer = await kept(host, connection, "standup")
    assert host.scheduler.get_job(str(timer.id)) is not None
    assert (await client.delete(f"/timers/{timer.id}")).json() == {"removed": str(timer.id)}
    assert host.scheduler.get_job(str(timer.id)) is None
    assert (await client.get("/timers")).json() == []
