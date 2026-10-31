"""Each user's rows are theirs alone: another user lists none of them and reaches none by id."""

import httpx
import pytest
from langchain_core.messages import AIMessage

from tests.agent.http.test_chats import saved
from tests.conftest import Connection
from tests.world.fakes import (
    OTHERS,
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
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.host import Host
from vasishta.kernel.memory.memory import Memory
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.protocols.webhook.notification import Notification
from vasishta.world.protocols.webhook.outcome import Notify
from vasishta.world.security.encryption import Encryption
from vasishta.world.timer.timer import Timer, TimerConfig, words

SAYS_HI = TimerConfig(cron="*/5 * * * *", outcome=Notify(message="hi"))
Two = tuple[httpx.AsyncClient, httpx.AsyncClient]


@pytest.fixture
def host(encryption: Encryption) -> Host:
    return host_for(Embedder().app, encryption, Outcomes())


async def apart(host: Host, connection: Connection) -> Two:
    """Two clients of one app: the first user's and another's; chats saved where the list reads."""
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    model = Scripted(replies=[AIMessage(content="hello"), AIMessage(content="again")])
    graph = graph_over(host, connections, model, kept, await saved(connection))
    app = application(host, connections, graph)
    return await signed_in(app), await signed_in(app, OTHERS)


async def test_memories_timers_and_notifications_are_the_users_own(
    host: Host, connection: Connection
) -> None:
    mine, theirs = await apart(host, connection)
    memory = await Memory.write(connection, USER, "fact", "ships on Mondays", vector("mondays"))
    label = "standup"
    timer = await Timer.write(
        connection, USER, label, SAYS_HI, vector(words(label, SAYS_HI.outcome))
    )
    event = await Event.tick(connection, timer.id, {"label": label, "at": "t"}, "t")
    assert event is not None
    told = await Notification.write(connection, event.id, "hi")

    assert (await theirs.get("/memories")).json() == []
    assert (await theirs.delete(f"/memories/{memory.id}")).status_code == 422
    assert [m["body"] for m in (await mine.get("/memories")).json()] == ["ships on Mondays"]

    assert (await theirs.get("/timers")).json() == []
    assert (await theirs.get(f"/timers/{timer.id}/events")).status_code == 422
    assert (await theirs.post(f"/timers/{timer.id}/stop")).status_code == 422
    assert (await theirs.delete(f"/timers/{timer.id}")).status_code == 422
    assert [row["label"] for row in (await mine.get("/timers")).json()] == [label]

    assert (await theirs.get("/notifications")).json() == []
    assert (await theirs.get("/notifications/all")).json() == []
    assert (await theirs.post(f"/notifications/{told.id}/read")).status_code == 422
    assert [n["id"] for n in (await mine.get("/notifications")).json()] == [str(told.id)]
    assert (await mine.post(f"/notifications/{told.id}/read")).json()["read_at"] is not None
    assert (await mine.get("/notifications")).json() == []
    assert [n["id"] for n in (await mine.get("/notifications/all")).json()] == [str(told.id)]

    assert (await theirs.get("/webhooks")).json() == []
    assert (await theirs.get("/journey")).json()["memories"] == []
    assert [m["body"] for m in (await mine.get("/journey")).json()["memories"]] == [
        "ships on Mondays"
    ]


async def test_a_chat_is_its_users_alone_to_list_read_and_go_on_with(
    host: Host, connection: Connection
) -> None:
    mine, theirs = await apart(host, connection)
    chat = (await mine.post("/chats", json={"text": "hi there"})).headers["x-chat"]
    assert [row["id"] for row in (await mine.get("/chats")).json()["chats"]] == [chat]
    assert (await mine.get("/chats")).json()["total"] == 1
    assert (await theirs.get("/chats")).json() == {"count": 0, "total": 0, "offset": 0, "chats": []}
    unseen = await theirs.get(f"/chats/{chat}")
    assert (unseen.status_code, unseen.json()["refusal"]) == (422, "malformed_call")
    refused = await theirs.post(f"/chats/{chat}", json={"text": "and again"})
    assert (refused.status_code, refused.json()["refusal"]) == (422, "malformed_call")
    assert (await theirs.post(f"/chats/{chat}", json={"approve": True})).status_code == 422
    assert [e["kind"] for e in (await mine.get(f"/chats/{chat}")).json()] == ["message", "answer"]
    assert (await theirs.get("/journey")).json()["chats"] == []
    assert [row["id"] for row in (await mine.get("/journey")).json()["chats"]] == [chat]
