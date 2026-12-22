"""The chat tools end to end on the server: fork, join, stop, tell and ps over a scripted model."""

import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path

import httpx
from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, HumanMessage, ToolCall
from pydantic import TypeAdapter

from tests.agent.http.test_chats import saved
from tests.conftest import Connection, Shop
from tests.world.fakes import Outcomes, Scripted, Transaction, graph_over, host_for, signed_in, step
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.interrupts import Interrupts
from vasishta.agent.providers.langchain.pointers import Pointers, unstamp
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.kernel.process.call import Joined, Process, Stopped, Told
from vasishta.pointers import bare
from vasishta.world.security.encryption import Encryption

#: Seconds the chats are given to settle once no turn is running, for a late result to land.
SETTLE = 0.3


@dataclass
class Gate:
    """Where model calls wait: the first ones given pass at once, the rest once it is let go."""

    passes: int = 0
    asked: asyncio.Event = field(default_factory=asyncio.Event)
    free: asyncio.Event = field(default_factory=asyncio.Event)

    async def through(self) -> None:
        if self.passes:
            self.passes -= 1
            return
        self.asked.set()
        await self.free.wait()


class Held(AgentMiddleware[AgentState[None], None, None]):
    """Before each model call: a forked chat waits at one gate, the user's own at the other."""

    def __init__(self, mine: Gate, forks: Gate) -> None:
        super().__init__()
        self.mine = mine
        self.forks = forks

    async def awrap_model_call(
        self,
        request: ModelRequest[None],
        handler: Callable[[ModelRequest[None]], Awaitable[ModelResponse[None]]],
    ) -> ModelResponse[None]:
        first = next(one for one in request.messages if isinstance(one, HumanMessage))
        forked = "Forked from chat#" in str(first.content)
        await (self.forks if forked else self.mine).through()
        return await handler(request)


async def client(
    shop: Shop,
    encryption: Encryption,
    folder: Path,
    connection: Connection,
    run: tuple[Scripted, Held],
) -> httpx.AsyncClient:
    """The app over the scripted model, every chat sharing it, held before each model call."""
    model, held = run
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens), held, Interrupts()]
    graph = graph_over(host, connections, model, kept, await saved(connection))
    return await signed_in(application(host, connections, graph))


async def settled(http: httpx.AsyncClient, chats: list[str]) -> None:
    """Back once none of the chats has a turn running, and none begins again soon after."""
    while True:
        for chat in chats:
            while (await http.get(f"/chats/{chat}/turn")).status_code == httpx.codes.OK:
                pass
        await asyncio.sleep(SETTLE)
        turns = [await http.get(f"/chats/{chat}/turn") for chat in chats]
        if all(turn.status_code != httpx.codes.OK for turn in turns):
            return


def results(read: list[dict[str, str]], name: str) -> list[str]:
    """Each result of the named tool in a chat read back, the JSON under its stamp."""
    return [
        unstamp(event["result"])[1]
        for event in read
        if event["kind"] == "tool_result" and event["name"] == name
    ]


def answers(read: list[dict[str, str]]) -> list[Joined]:
    """Each answer of fork in a chat read back."""
    return [Joined.model_validate_json(one) for one in results(read, "fork")]


async def pair(http: httpx.AsyncClient) -> tuple[str, str]:
    """The chat the user opened and the one forked from it, read again until both are saved."""
    found: dict[bool, str] = {}
    while len(found) < len((False, True)):
        for chat in (await http.get("/chats")).json()["chats"]:
            read = (await http.get(f"/chats/{chat['id']}")).json()
            found["Forked from chat#" in said(read)[0]] = str(chat["id"])
    return found[False], found[True]


def free() -> Held:
    """A hold that lets every model call through."""
    mine, forks = Gate(), Gate()
    mine.free.set()
    forks.free.set()
    return Held(mine, forks)


def said(read: list[dict[str, str]]) -> list[str]:
    return [event["content"] for event in read if event["kind"] in ("message", "answer")]


async def test_a_fork_waited_on_answers_with_the_forked_chats_answer(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    split = step("f1", "fork", reason="count apart", task="count the boxes", wait=True)
    model = Scripted(replies=[split, AIMessage(content="three"), AIMessage(content="it is three")])
    async with await client(shop, encryption, folder, connection, (model, free())) as http:
        chat = (await http.post("/chats", json={"text": "how many boxes"})).headers["x-chat"]
        read = (await http.get(f"/chats/{chat}")).json()
        (forked,) = answers(read)
        assert (forked.state, forked.answer) == ("answered", "three")
        assert said(read)[-1].endswith("it is three")
        child = (await http.get(f"/chats/{bare(forked.chat)}")).json()
        assert f"Forked from chat#{chat} at answer#" in said(child)[0]
        assert "count the boxes" in said(child)[0]


async def test_a_forked_chats_words_stay_off_the_stream_of_the_chat_that_forked_it(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    split = step("f1", "fork", reason="count apart", task="count the boxes", wait=True)
    model = Scripted(replies=[split, AIMessage(content="three"), AIMessage(content="it is three")])
    async with await client(shop, encryption, folder, connection, (model, free())) as http:
        streamed = (await http.post("/chats", json={"text": "how many boxes"})).text
    frames = [
        json.loads(line[len("data: ") :])
        for line in streamed.splitlines()
        if line.startswith("data: ")
    ]
    texts = [frame["content"] for frame in frames if frame["kind"] == "text"]
    assert "three" not in texts
    assert "it is three" in texts


async def test_two_forks_in_one_step_run_at_once_and_each_answers(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    calls = [
        ToolCall(id=one, name="fork", args={"reason": "apart", "task": f"part {one}", "wait": True})
        for one in ("1", "2")
    ]
    done = AIMessage(content="done")
    both = AIMessage(content="", tool_calls=calls)
    model = Scripted(replies=[both, done, done.model_copy(), AIMessage(content="all done")])
    async with await client(shop, encryption, folder, connection, (model, free())) as http:
        chat = (await http.post("/chats", json={"text": "do both"})).headers["x-chat"]
        read = (await http.get(f"/chats/{chat}")).json()
        forked = answers(read)
        assert [(one.state, one.answer) for one in forked] == [("answered", "done")] * 2
        assert forked[0].chat != forked[1].chat
        assert said(read)[-1].endswith("all done")


async def test_a_fork_not_waited_on_answers_running_then_its_answer_and_join(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    mine, forks = Gate(), Gate()
    mine.free.set()
    split = step("f1", "fork", reason="count apart", task="count the boxes")
    model = Scripted(replies=[split, AIMessage(content="on it")])
    async with await client(
        shop, encryption, folder, connection, (model, Held(mine, forks))
    ) as http:
        chat = (await http.post("/chats", json={"text": "how many boxes"})).headers["x-chat"]
        (forked,) = answers((await http.get(f"/chats/{chat}")).json())
        assert forked.state == "running"
        child = bare(forked.chat)
        model.replies.extend([AIMessage(content="three"), AIMessage(content="noted")])
        forks.free.set()
        await settled(http, [chat, child])
        late = answers((await http.get(f"/chats/{chat}")).json())[-1]
        assert (late.state, late.answer) == ("answered", "three")
        have = step("j1", "join", reason="have it", chats=[f"chat#{child}"])
        model.replies.extend([have, AIMessage(content="three it is")])
        await http.post(f"/chats/{chat}", json={"text": "and the count?"})
        (joined,) = results((await http.get(f"/chats/{chat}")).json(), "join")
        expected = Joined(chat=f"chat#{child}", state="answered", answer="three")
        assert TypeAdapter(list[Joined]).validate_json(joined) == [expected]


async def test_a_fork_that_pauses_for_the_user_frees_its_parent_and_answers_once_they_act(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    split = step("f1", "fork", reason="tidy apart", task="remove the shop", wait=True)
    removal = step("u1", "uninstall", reason="tidy", names=["shop"])
    model = Scripted(replies=[split, removal, AIMessage(content="you are needed")])
    async with await client(shop, encryption, folder, connection, (model, free())) as http:
        chat = (await http.post("/chats", json={"text": "remove the shop"})).headers["x-chat"]
        read = (await http.get(f"/chats/{chat}")).json()
        (forked,) = answers(read)
        assert f"{forked.chat}, forked from this chat, is waiting on the user." in said(read)[-2]
        assert said(read)[-1].endswith("you are needed")
        model.replies.extend([AIMessage(content="left as it was"), AIMessage(content="noted")])
        child = bare(forked.chat)
        await http.post(f"/chats/{child}", json={"approve": False})
        await settled(http, [chat, child])
        late = answers((await http.get(f"/chats/{chat}")).json())[-1]
        assert (late.state, late.answer) == ("answered", "left as it was")


async def test_ps_shows_a_forked_chat_running_and_stop_cuts_it(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    mine, forks = Gate(passes=2), Gate()
    split = step("f1", "fork", reason="count apart", task="count the boxes", wait=False)
    model = Scripted(replies=[split, step("p1", "ps", reason="what runs")])
    async with await client(
        shop, encryption, folder, connection, (model, Held(mine, forks))
    ) as http:
        turn = asyncio.create_task(http.post("/chats", json={"text": "how many boxes"}))
        await asyncio.gather(mine.asked.wait(), forks.asked.wait())
        chat, child = await pair(http)
        cut = step("s1", "stop", reason="not needed", chats=[f"chat#{child}"])
        model.replies.extend([cut, AIMessage(content="stopped"), AIMessage(content="noted")])
        mine.free.set()
        await turn
        await settled(http, [chat, child])
        read = (await http.get(f"/chats/{chat}")).json()
        shown = json.loads(results(read, "ps")[0])
        assert shown["windows"] == []
        listed = TypeAdapter(list[Process]).validate_python(shown["chats"])
        rows = {row.chat: row for row in listed}
        here, forked = rows[f"chat#{chat}"], rows[f"chat#{child}"]
        assert (here.here, here.children, forked.here) == (True, [f"chat#{child}"], False)
        assert forked.parent == f"chat#{chat}"
        assert "count the boxes" in forked.asked
        (stopped,) = results(read, "stop")
        assert Stopped.model_validate_json(stopped).chats == [f"chat#{child}"]
        assert answers(read)[-1].state == "no answer"
        assert "answer" not in [one["kind"] for one in (await http.get(f"/chats/{child}")).json()]


async def test_tell_reaches_a_forked_chat_and_it_goes_on_with_the_words(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    mine, forks = Gate(passes=1), Gate()
    split = step("f1", "fork", reason="count apart", task="count the boxes", wait=False)
    model = Scripted(replies=[split])
    async with await client(
        shop, encryption, folder, connection, (model, Held(mine, forks))
    ) as http:
        turn = asyncio.create_task(http.post("/chats", json={"text": "how many boxes"}))
        await asyncio.gather(mine.asked.wait(), forks.asked.wait())
        chat, child = await pair(http)
        say = step("t1", "tell", reason="units", chat=f"chat#{child}", text="count in metres")
        model.replies.extend([say, AIMessage(content="told")])
        mine.free.set()
        await turn
        replies = ["three", "three metres", "noted", "noted"]
        model.replies.extend(AIMessage(content=one) for one in replies)
        forks.free.set()
        await settled(http, [chat, child])
        heard = said((await http.get(f"/chats/{child}")).json())
        assert any(
            f"From chat#{chat}, another of your chats:\ncount in metres" in one for one in heard
        )
        assert heard[-1].endswith("three metres")
        (told,) = results((await http.get(f"/chats/{chat}")).json(), "tell")
        assert Told.model_validate_json(told).chat == f"chat#{child}"


async def test_stop_refuses_a_chat_not_forked_from_this_one(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    cut = step("s1", "stop", reason="tidy up", chats=["chat#000000000000"])
    model = Scripted(replies=[cut, AIMessage(content="could not")])
    async with await client(shop, encryption, folder, connection, (model, free())) as http:
        chat = (await http.post("/chats", json={"text": "stop it"})).headers["x-chat"]
        (refused,) = results((await http.get(f"/chats/{chat}")).json(), "stop")
        assert json.loads(refused)["refusal"] == "not_allowed"
