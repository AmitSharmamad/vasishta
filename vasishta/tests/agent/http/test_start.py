"""An agent outcome: an event starts a chat on its context, and the user is told how it ended."""

import asyncio
import json
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID

import httpx
from langchain_core.messages import AIMessage, ToolMessage

from tests.agent.http.test_chats import saved
from tests.conftest import Connection, Shop
from tests.world.fakes import (
    OTHER,
    USER,
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    signed_in,
    step,
    vector,
)
from tests.world.protocols.webhook.test_receive import BODY, listen, signed
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.citations import Citations, in_window
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.host import Host
from vasishta.pointers import named, short, shown
from vasishta.world.ingress.event import Event
from vasishta.world.ingress.notification import Notification
from vasishta.world.ingress.outcome import Agent
from vasishta.world.security.encryption import Encryption
from vasishta.world.timer.scheduler import fire
from vasishta.world.timer.timer import Timer, TimerConfig, words

CONTEXT = "Say which issue was opened."
EVERY = TimerConfig(cron="0 * * * *", outcome=Agent(context=CONTEXT))


@dataclass(frozen=True)
class Served:
    """The app over a scripted model, its host, and the user's own client."""

    host: Host
    connection: Connection
    model: Scripted
    http: httpx.AsyncClient

    async def fired(self) -> Event:
        """A timer's fire carried to its end: the event as the chat's turn left it."""
        near = vector(words("hourly", EVERY.outcome))
        timer = await Timer.write(self.connection, USER, "hourly", EVERY, near)
        await fire(self.host, Transaction(self.connection).connections, timer.id)
        await asyncio.gather(*self.host.tasks)
        return (await Event.for_timer(self.connection, timer.id))[0]


async def served(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection, **overrides: object
) -> Served:
    host = host_for(shop.app, encryption, Outcomes(), files=folder, judge=None, **overrides)
    connections = Transaction(connection).connections
    model = Scripted(replies=[])
    kept = [pauses(), Pointers(host.config.window_tokens), Citations(host, connections)]
    graph = graph_over(host, connections, model, kept, await saved(connection))
    http = await signed_in(application(host, connections, graph))
    return Served(host, connection, model, http)


async def test_a_webhooks_event_starts_a_chat_that_reads_it_and_the_answer_is_told(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection, service_id: UUID
) -> None:
    del service_id
    app = await served(shop, encryption, folder, connection)
    registered = await listen(app.host, connection, shop, Agent(context=CONTEXT))
    headers = signed(registered.secret, BODY, "issues", "d1")
    app.model.replies.append(AIMessage(content="Issue 5 was opened."))
    sent = await app.http.post(f"/webhooks/{registered.token}", content=BODY, headers=headers)
    assert sent.status_code == httpx.codes.ACCEPTED
    await asyncio.gather(*app.host.tasks)
    (event,) = await Event.for_webhook(connection, registered.row.id)
    assert event.state == "done"
    (told,) = await Notification.unread(connection, USER)
    assert (told.message, told.outcome_kind) == ("Issue 5 was opened.", "agent")
    first = str(app.model.seen[0][1].content)
    assert CONTEXT in first
    assert shown("event", event.id) in first
    assert "opened" not in first.replace(CONTEXT, "")
    chat = await app.http.get(f"/chats/{short(event.id)}")
    assert [one["kind"] for one in chat.json()] == ["message", "answer"]


async def test_read_opens_the_users_event_as_a_result_and_never_as_their_word(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection)
    app.model.replies.append(AIMessage(content="done"))
    event = await app.fired()
    look = step("r1", "read", reason="what arrived", pointer=shown("event", event.id))
    app.model.replies.extend([look, AIMessage(content="read")])
    await app.http.post("/chats", json={"text": "what was it?"})
    result = app.model.seen[-1][-1]
    assert isinstance(result, ToolMessage)
    stamp, _, body = str(result.content).partition("\n")
    assert json.loads(body)["payload"]["label"] == "hourly"
    cited, _ = in_window([stamp.strip("[]")], [result])
    assert [one.role for one in cited] == ["result"]
    assert await Event.mine(connection, OTHER, short(event.id)) is None


async def test_an_event_too_long_for_the_window_is_read_as_a_file(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection, response_chars=10)
    app.model.replies.append(AIMessage(content="done"))
    event = await app.fired()
    look = step("r1", "read", reason="what arrived", pointer=shown("event", event.id))
    app.model.replies.extend([look, AIMessage(content="read")])
    await app.http.post("/chats", json={"text": "what was it?"})
    body = json.loads(str(app.model.seen[-1][-1].content).partition("\n")[2])
    kept = folder / Path(body["file"]["path"]).name
    assert json.loads(kept.read_text())["payload"] == event.payload


async def test_a_chat_that_waits_on_the_user_says_so_and_goes_on_with_their_answer(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection)
    gone = step("u1", "unschedule", reason="no longer needed", id=named("timer", "0" * 12))
    app.model.replies.extend([gone, AIMessage(content="left as it was")])
    event = await app.fired()
    assert event.state == "done"
    (told,) = await Notification.unread(connection, USER)
    assert told.message == f"Waiting for you: {CONTEXT}"
    decided = await app.http.post(f"/chats/{short(event.id)}", json={"approve": False})
    assert "left as it was" in decided.text


async def test_a_chat_that_fails_leaves_its_event_failed_with_the_reason(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection)
    event = await app.fired()  # the model has no reply to give
    assert event.state == "failed"
    assert event.error == "IndexError: pop from empty list"
    assert await Notification.unread(connection, USER) == []
