"""An agent outcome: each event goes into the chat that set it up, and the user is told."""

import asyncio
import json
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from tests.agent.http.test_chats import saved
from tests.agent.http.test_turns import QUEUED, Waiting, kinds
from tests.conftest import Connection, Shop
from tests.world.fakes import (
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
from vasishta.agent.http.ingress import UNANSWERED
from vasishta.agent.http.server import fitted, refused
from vasishta.agent.providers.langchain.agent import Middleware
from vasishta.agent.providers.langchain.citations import Citations
from vasishta.agent.providers.langchain.interrupts import Interrupts
from vasishta.agent.providers.langchain.lookup import Lookup
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.agent.tools.world.schedule import schedule
from vasishta.host import Host
from vasishta.pointers import named, shown
from vasishta.world.core.refusals import Refused
from vasishta.world.ingress.event import Event
from vasishta.world.ingress.notification import Notification
from vasishta.world.ingress.outcome import Agent, Notify
from vasishta.world.security.encryption import Encryption
from vasishta.world.timer.call import ScheduleCall
from vasishta.world.timer.scheduler import fire
from vasishta.world.timer.timer import Timer, TimerConfig, words

CONTEXT = "Say which issue was opened."
#: How many times, a short wait apart, a test looks for its event to be ended.
LOOKS = 100


@dataclass(frozen=True)
class Served:
    """The app over a scripted model, its host, and the user's own client."""

    host: Host
    connection: Connection
    model: Scripted
    http: httpx.AsyncClient

    async def chat(self, *replies: AIMessage) -> str:
        """A chat the user began, its first turn answered with these replies."""
        self.model.replies.extend(replies or [AIMessage(content="watching")])
        return (await self.http.post("/chats", json={"text": "keep an eye on it"})).headers[
            "x-chat"
        ]

    async def fired(self, chat: str) -> Event:
        """A timer set up in the chat, fired once, its event as the chat left it."""
        config = TimerConfig(cron="0 * * * *", outcome=Agent(context=CONTEXT), chat=chat)
        near = vector(words("hourly", config.outcome))
        timer = await Timer.write(self.connection, USER, "hourly", config, near)
        await fire(self.host, Transaction(self.connection).connections, timer.id)
        return await self.ended(timer.id)

    async def ended(self, timer_id: UUID) -> Event:
        """The timer's fire once its chat has ended it, or as it stands when that takes too long."""
        for _ in range(LOOKS):
            (event,) = await Event.for_timer(self.connection, timer_id)
            if event.state != "received":
                break
            await asyncio.sleep(QUEUED / 10)
        return event


async def served(
    shop: Shop,
    encryption: Encryption,
    folder: Path,
    connection: Connection,
    *also: Middleware,
    **overrides: object,
) -> Served:
    host = host_for(shop.app, encryption, Outcomes(), files=folder, judge=None, **overrides)
    connections = Transaction(connection).connections
    model = Scripted(replies=[])
    saver = await saved(connection)
    kept = [
        pauses(),
        Lookup(host, connections),
        Pointers(host.config.window_tokens),
        Citations(host, connections, saver),
        *also,
    ]
    graph = graph_over(host, connections, model, [*kept, Interrupts()], saver)
    built = FastAPI(exception_handlers={Refused: refused})
    host.later(fitted(built, host, connections, graph).listen())
    http = await signed_in(built)
    return Served(host, connection, model, http)


async def test_a_fire_goes_into_the_chat_that_set_it_up_and_its_answer_is_told(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection)
    chat = await app.chat()
    app.model.replies.append(AIMessage(content="The hour came."))
    event = await app.fired(chat)
    assert event.state == "done"
    read = (await app.http.get(f"/chats/{chat}")).json()
    assert kinds(read) == ["message", "answer", "tool_result", "answer"]
    assert (read[2]["name"], read[2]["id"]) == ("event", shown("event", event.id))
    seen = app.model.seen[-1][-1]
    assert isinstance(seen, HumanMessage)
    assert str(seen.content).startswith(f"[{shown('event', event.id)}]")
    assert CONTEXT in str(seen.content)
    (told,) = await Notification.unread(connection, USER)
    assert (told.message, told.chat) == ("The hour came.", chat)


async def test_a_webhooks_event_goes_into_its_chat_as_data_and_never_as_the_users_word(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection, service_id: UUID
) -> None:
    del service_id
    app = await served(shop, encryption, folder, connection)
    chat = await app.chat()
    registered = await listen(app.host, connection, shop, Agent(context=CONTEXT), chat)
    app.model.replies.append(AIMessage(content="Issue 5 was opened."))
    headers = signed(registered.secret, BODY, "issues", "d1")
    sent = await app.http.post(f"/webhooks/{registered.token}", content=BODY, headers=headers)
    assert sent.status_code == httpx.codes.ACCEPTED
    for _ in range(LOOKS):
        (event,) = await Event.for_webhook(connection, registered.row.id)
        if event.state != "received":
            break
        await asyncio.sleep(QUEUED / 10)
    assert event.state == "done"
    message = next(m for m in app.model.seen[-1] if shown("event", event.id) in str(m.content))
    assert '"number":5' in str(message.content)
    said = [str(m.content) for m in app.model.seen[-1] if isinstance(m, HumanMessage)]
    assert [one.split("\n", 1)[0].startswith("[user#") for one in said] == [True, False]


async def test_an_event_that_comes_while_the_chat_works_is_taken_in_after_it(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    app = await served(shop, encryption, folder, connection, waiting)
    waiting.free.set()
    chat = await app.chat()
    waiting.free.clear()
    waiting.asked.clear()
    app.model.replies.extend([AIMessage(content="looked"), AIMessage(content="and the hour")])
    turn = asyncio.create_task(app.http.post(f"/chats/{chat}", json={"text": "look"}))
    await waiting.asked.wait()
    fired = asyncio.create_task(app.fired(chat))
    await asyncio.sleep(QUEUED)
    waiting.free.set()
    await turn
    event = await fired
    read = (await app.http.get(f"/chats/{chat}")).json()
    assert kinds(read) == ["message", "answer", "message", "answer", "tool_result", "answer"]
    (told,) = await Notification.unread(connection, USER)
    assert (event.state, told.message) == ("done", "and the hour")


async def test_an_event_follows_its_chat_to_the_one_it_moved_on_to(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection)
    begin = step("n1", "new", reason="done here", brief="watch the hour there")
    chat = await app.chat(begin, AIMessage(content="moved"), AIMessage(content="there"))
    app.model.replies.append(AIMessage(content="seen there"))
    event = await app.fired(chat)
    listed = [one["id"] for one in (await app.http.get("/chats")).json()["chats"]]
    fresh = next(one for one in listed if one != chat)
    there = (await app.http.get(f"/chats/{fresh}")).json()
    here = (await app.http.get(f"/chats/{chat}")).json()
    assert ("tool_result", "event") in [(e["kind"], e.get("name")) for e in there]
    assert "event" not in [e.get("name") for e in here]
    assert event.state == "done"


async def test_a_chat_that_waits_on_the_user_says_so_and_goes_on_with_their_answer(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection)
    chat = await app.chat()
    gone = step("u1", "unschedule", reason="no longer needed", id=named("timer", "0" * 12))
    app.model.replies.extend([gone, AIMessage(content="left as it was")])
    event = await app.fired(chat)
    assert event.state == "done"
    (told,) = await Notification.unread(connection, USER)
    assert told.message == f"Waiting for you: {CONTEXT}"
    decided = await app.http.post(f"/chats/{chat}", json={"approve": False})
    assert "left as it was" in decided.text


async def test_a_chat_with_no_answer_fails_its_event_and_says_so(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection)
    chat = await app.chat()
    event = await app.fired(chat)  # the model has no reply to give
    assert (event.state, event.error) == ("failed", UNANSWERED)
    (told,) = await Notification.unread(connection, USER)
    assert told.message == f"No answer came: {CONTEXT}"


async def test_read_opens_an_event_in_the_chat_and_a_long_one_is_a_file(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection, response_chars=10)
    chat = await app.chat()
    app.model.replies.append(AIMessage(content="seen"))
    event = await app.fired(chat)
    look = step("r1", "read", reason="what arrived", pointer=shown("event", event.id))
    app.model.replies.extend([look, AIMessage(content="read")])
    await app.http.post(f"/chats/{chat}", json={"text": "what was it?"})
    result = app.model.seen[-1][-1]
    assert isinstance(result, ToolMessage)
    body = json.loads(str(result.content).split("\n")[-1])
    kept = folder / Path(body["file"]["path"]).name
    assert json.loads(kept.read_text())["payload"] == event.payload


async def test_an_agent_outcome_set_up_outside_a_chat_refuses(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    app = await served(shop, encryption, folder, connection)
    call = ScheduleCall(label="hourly", cron="0 * * * *", outcome=Agent(context=CONTEXT))
    with pytest.raises(Refused, match="set it up from a chat"):
        await schedule(app.host, connection, USER, call)


async def test_only_an_agent_outcomes_events_not_yet_ended_are_handed_over_again(
    connection: Connection,
) -> None:
    configs = {
        "agent": TimerConfig(cron="0 * * * *", outcome=Agent(context=CONTEXT), chat="0" * 12),
        "notify": TimerConfig(cron="0 * * * *", outcome=Notify(message="hi")),
    }
    ticks = {}
    for label, config in configs.items():
        timer = await Timer.write(connection, USER, label, config, vector(label))
        tick = await Event.tick(connection, timer.id, {}, "at")
        assert tick is not None
        ticks[label] = tick
    assert [one.id for one in await Event.received(connection)] == [ticks["agent"].id]
