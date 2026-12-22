"""A turn runs apart from its reader: it ends without one, is followed late, and is stopped."""

import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import UTC, datetime
from functools import partial
from pathlib import Path
from uuid import uuid4

import httpx
from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import InputAgentState, ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, HumanMessage

from tests.agent.http.test_chats import saved
from tests.conftest import Connection, Shop
from tests.world.fakes import Outcomes, Scripted, Transaction, graph_over, host_for, signed_in, step
from vasishta.agent.http.process import fork
from vasishta.agent.http.server import application
from vasishta.agent.http.turns import Payload, Turns
from vasishta.agent.http.users import Me
from vasishta.agent.providers.langchain.interrupts import Interrupts
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.world.security.encryption import Encryption

#: Seconds for a message sent to a running turn to reach its place in the wait.
QUEUED = 0.3
#: Who reads GET /ps in the test that reads it.
ME = Me(id=uuid4(), username="me@example.com", name="Me", admin=False, expires_at=datetime.now(UTC))


class Waiting(AgentMiddleware[AgentState[None], None, None]):
    """Before each model call: says the model was asked, and goes on only once it is let go."""

    def __init__(self) -> None:
        super().__init__()
        self.asked = asyncio.Event()
        self.free = asyncio.Event()

    async def awrap_model_call(
        self,
        request: ModelRequest[None],
        handler: Callable[[ModelRequest[None]], Awaitable[ModelResponse[None]]],
    ) -> ModelResponse[None]:
        self.asked.set()
        await self.free.wait()
        return await handler(request)


async def client(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection, waiting: Waiting
) -> httpx.AsyncClient:
    """The app over a model with two replies, each held until the test lets it go."""
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    model = Scripted(replies=[AIMessage(content="hello"), AIMessage(content="again")])
    kept = [pauses(), Pointers(host.config.window_tokens), waiting]
    graph = graph_over(host, connections, model, kept, await saved(connection))
    return await signed_in(application(host, connections, graph))


async def working(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection, waiting: Waiting
) -> httpx.AsyncClient:
    """The app over a model that makes one call and then answers, held before each reply."""
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    look = step("b1", "bash", reason="look around", script="echo here")
    model = Scripted(replies=[look, AIMessage(content="did both")])
    kept = [pauses(), Pointers(host.config.window_tokens), waiting, Interrupts()]
    graph = graph_over(host, connections, model, kept, await saved(connection))
    return await signed_in(application(host, connections, graph))


async def begun(http: httpx.AsyncClient, waiting: Waiting) -> str:
    """A chat whose first turn has ended, and the model held again for the turn after it."""
    waiting.free.set()
    chat = (await http.post("/chats", json={"text": "hi"})).headers["x-chat"]
    waiting.free.clear()
    waiting.asked.clear()
    return chat


async def ended(http: httpx.AsyncClient, chat: str) -> None:
    """Wait for the chat's running turn to end, by following it until none is running."""
    while (await http.get(f"/chats/{chat}/turn")).status_code == httpx.codes.OK:
        pass


def kinds(read: list[dict[str, str]]) -> list[str]:
    return [event["kind"] for event in read]


async def test_a_turn_runs_to_its_end_when_its_reader_leaves(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    async with await client(shop, encryption, folder, connection, waiting) as http:
        chat = await begun(http, waiting)
        leaving = asyncio.create_task(http.post(f"/chats/{chat}", json={"text": "and you"}))
        await waiting.asked.wait()
        leaving.cancel()
        waiting.free.set()
        await ended(http, chat)
        read = (await http.get(f"/chats/{chat}")).json()
        assert kinds(read) == ["message", "answer", "message", "answer"]
        assert read[-1]["content"].endswith("again")


async def test_a_running_turn_is_followed_from_its_first_event(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    async with await client(shop, encryption, folder, connection, waiting) as http:
        chat = await begun(http, waiting)
        idle = await http.get(f"/chats/{chat}/turn")
        assert (idle.status_code, idle.json()["refusal"]) == (409, "not_live")
        turn = asyncio.create_task(http.post(f"/chats/{chat}", json={"text": "and you"}))
        await waiting.asked.wait()
        read = (await http.get(f"/chats/{chat}")).json()
        assert kinds(read) == ["message", "answer", "message"]
        assert read[-1]["content"].endswith("and you")
        late = asyncio.create_task(http.get(f"/chats/{chat}/turn"))
        waiting.free.set()
        followed = await late
        assert followed.headers["x-chat"] == chat
        assert "no-transform" in followed.headers["cache-control"]
        assert "event: answer" in followed.text
        assert followed.text == (await turn).text
        assert (await http.get(f"/chats/{chat}/turn")).status_code == httpx.codes.CONFLICT


async def test_a_stopped_turn_ends_where_it_is_and_the_chat_takes_the_next(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    async with await client(shop, encryption, folder, connection, waiting) as http:
        chat = await begun(http, waiting)
        turn = asyncio.create_task(http.post(f"/chats/{chat}", json={"text": "and you"}))
        await waiting.asked.wait()
        assert (await http.post(f"/chats/{chat}/stop")).json() == {"stopped": chat}
        assert "event: answer" not in (await turn).text
        stopped = await http.post(f"/chats/{chat}/stop")
        assert (stopped.status_code, stopped.json()["refusal"]) == (409, "not_live")
        assert kinds((await http.get(f"/chats/{chat}")).json()) == ["message", "answer", "message"]
        waiting.free.set()
        await http.post(f"/chats/{chat}", json={"text": "go on"})
        read = (await http.get(f"/chats/{chat}")).json()
        assert kinds(read) == ["message", "answer", "message", "message", "answer"]
        missing = await http.post("/chats/nothing/stop")
        assert (missing.status_code, missing.json()["refusal"]) == (422, "malformed_call")


async def test_a_message_sent_while_a_turn_runs_goes_in_before_its_next_model_call(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    async with await working(shop, encryption, folder, connection, waiting) as http:
        turn = asyncio.create_task(http.post("/chats", json={"text": "look"}))
        await waiting.asked.wait()
        chat = (await http.get("/chats")).json()["chats"][0]["id"]
        more = asyncio.create_task(http.post(f"/chats/{chat}", json={"text": "and say so"}))
        decided = await http.post(f"/chats/{chat}", json={"approve": True})
        assert (decided.status_code, decided.json()["refusal"]) == (409, "not_live")
        waiting.free.set()
        assert (await more).text == (await turn).text
        said = [block for block in (await turn).text.split("\n\n") if "event: message" in block]
        assert ("and say so" in said[0], len(said)) == (True, 1)
        read = (await http.get(f"/chats/{chat}")).json()
        assert kinds(read) == ["message", "tool_call", "tool_result", "message", "answer"]
        assert read[3]["content"].endswith("and say so")


async def test_a_message_sent_on_a_turns_last_model_call_begins_the_next_turn(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    async with await client(shop, encryption, folder, connection, waiting) as http:
        turn = asyncio.create_task(http.post("/chats", json={"text": "hi"}))
        await waiting.asked.wait()
        chat = (await http.get("/chats")).json()["chats"][0]["id"]
        more = asyncio.create_task(http.post(f"/chats/{chat}", json={"text": "and you"}))
        waiting.free.set()
        assert "hello" in (await turn).text
        assert (await more).status_code == httpx.codes.OK
        await ended(http, chat)
        read = (await http.get(f"/chats/{chat}")).json()
        assert kinds(read) == ["message", "answer", "message", "answer"]
        assert (read[2]["content"].endswith("and you"), read[3]["content"].endswith("again")) == (
            True,
            True,
        )


async def test_a_message_left_waiting_by_a_stopped_turn_goes_in_ahead_of_the_next(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    async with await client(shop, encryption, folder, connection, waiting) as http:
        turn = asyncio.create_task(http.post("/chats", json={"text": "first"}))
        await waiting.asked.wait()
        chat = (await http.get("/chats")).json()["chats"][0]["id"]
        left = asyncio.create_task(http.post(f"/chats/{chat}", json={"text": "second"}))
        await asyncio.sleep(QUEUED)
        await http.post(f"/chats/{chat}/stop")
        await asyncio.gather(turn, left)
        waiting.free.set()
        await http.post(f"/chats/{chat}", json={"text": "third"})
        read = (await http.get(f"/chats/{chat}")).json()
        assert kinds(read) == ["message", "message", "message", "answer"]
        assert [e["content"].split("\n", 1)[1] for e in read[:3]] == ["first", "second", "third"]


async def test_a_message_sent_to_a_new_chat_while_its_first_turn_runs_waits_for_it(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    begin = step("n1", "new", reason="done here", brief="go on there")
    replies = [begin, AIMessage("moved"), AIMessage("there"), AIMessage("and this too")]
    kept = [pauses(), Pointers(host.config.window_tokens), waiting, Interrupts()]
    graph = graph_over(host, connections, Scripted(replies=replies), kept, await saved(connection))
    async with await signed_in(application(host, connections, graph)) as http:
        turn = asyncio.create_task(http.post("/chats", json={"text": "go"}))
        for _ in range(2):
            await waiting.asked.wait()
            waiting.asked.clear()
            waiting.free.set()
            await asyncio.sleep(0)
            waiting.free.clear()
        await waiting.asked.wait()
        listed = [one["id"] for one in (await http.get("/chats")).json()["chats"]]
        opened = [(await http.get(f"/chats/{one}")).json()[0]["kind"] for one in listed]
        fresh = listed[opened.index("opening")]
        more = asyncio.create_task(http.post(f"/chats/{fresh}", json={"text": "and this"}))
        await asyncio.sleep(QUEUED)
        waiting.free.set()
        await asyncio.gather(turn, more)
        await ended(http, fresh)
        read = (await http.get(f"/chats/{fresh}")).json()
        assert kinds(read) == ["opening", "message", "answer", "message", "answer"]
        assert [read[2]["content"].split("\n", 1)[1], read[4]["content"].split("\n", 1)[1]] == [
            "there",
            "and this too",
        ]


async def held(gate: asyncio.Event, payload: Payload) -> AsyncIterator[str]:
    """A turn that makes one frame once the gate opens, whatever it took in."""
    await gate.wait()
    yield f"data: {payload!r}\n\n"


async def test_ps_sends_the_list_again_as_a_turn_begins_and_again_as_it_ends(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    graph = graph_over(host, connections, Scripted(replies=[]), [], await saved(connection))
    turns = Turns(graph)
    reading = turns.lists(ME)
    first = await anext(reading)
    gate = asyncio.Event()
    turns.begin("c1", partial(held, gate), InputAgentState(messages=[]), 0)
    begun = await anext(reading)
    gate.set()
    ended = await anext(reading)
    await reading.aclose()
    # The chat is no one's saved chat, so each list is empty; what is proven is that one is sent.
    assert [first, begun, ended] == ["data: []\n\n"] * 3
    assert turns.running == {}
    assert turns.readers == []


async def test_ps_lists_a_forked_chat_before_its_first_save(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    graph = graph_over(host, connections, Scripted(replies=[]), [], await saved(connection))
    turns, gate = Turns(graph), asyncio.Event()
    asked = InputAgentState(messages=[HumanMessage("how many boxes")])
    await graph.aupdate_state(config_for("mine", ME.id), asked)
    turns.begin("mine", partial(held, gate), asked, 0)
    fork(turns, "mine", lambda _, payload: held(gate, payload), "forked", HumanMessage("count"))
    rows = {row.chat: row for row in await turns.listed(ME)}
    gate.set()
    assert (rows["chat#forked"].parent, rows["chat#forked"].asked) == ("chat#mine", "count")
