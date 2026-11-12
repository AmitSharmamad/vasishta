"""A call not waited on answers at once; its result arrives later and the agent takes it in."""

import asyncio
from pathlib import Path

import httpx
import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from pydantic import ValidationError

from tests.agent.http.test_chats import saved
from tests.agent.http.test_turns import Waiting, kinds
from tests.conftest import Connection, Shop
from tests.world.fakes import Outcomes, Scripted, Transaction, graph_over, host_for, signed_in, step
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.citations import BY_NAME
from vasishta.agent.providers.langchain.interrupts import Interrupts
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.world.security.encryption import Encryption

#: What each run prints; the first takes long enough to end after the turn that began it.
SLOW = "sleep 0.4; echo slept"
#: Long enough that the slow run has ended before this one answers.
SLOWER = "sleep 1.2; echo waited"
#: Long enough to be stopped well before it ends.
LONG = "sleep 3; echo finished"


async def client(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection, model: Scripted
) -> httpx.AsyncClient:
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens), Interrupts()]
    graph = graph_over(host, connections, model, kept, await saved(connection))
    return await signed_in(application(host, connections, graph))


async def held(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection, waiting: Waiting
) -> httpx.AsyncClient:
    """The app over a model that starts a long run it does not wait for, then is held."""
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    run = step("b1", "bash", reason="a long run", script=LONG, wait=False)
    model = Scripted(replies=[run, AIMessage(content="never said")])
    kept = [pauses(), Pointers(host.config.window_tokens), waiting, Interrupts()]
    graph = graph_over(host, connections, model, kept, await saved(connection))
    return await signed_in(application(host, connections, graph))


def results(read: list[dict[str, str]]) -> list[str]:
    """Each tool result of a chat read back, less its pointer line."""
    return [e["result"].split("\n", 1)[1] for e in read if e["kind"] == "tool_result"]


def test_only_a_tool_that_lasts_takes_wait_and_a_call_waits_unless_it_says_not() -> None:
    bash: dict[str, object] = {"reason": "list", "citations": [], "script": "ls"}
    assert BY_NAME["bash"].split(bash).wait is True
    assert BY_NAME["bash"].split({**bash, "wait": False}).wait is False
    assert "wait" in BY_NAME["python"].shape.model_fields
    assert "wait" not in BY_NAME["fetch"].shape.model_fields
    with pytest.raises(ValidationError):
        BY_NAME["fetch"].split({"reason": "r", "citations": [], "service": "shop", "wait": False})


async def test_a_call_not_waited_on_answers_at_once_and_its_result_wakes_the_chat(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    run = step("b1", "bash", reason="a slow run", script=SLOW, wait=False)
    replies = [run, AIMessage(content="started"), AIMessage(content="it slept")]
    model = Scripted(replies=replies)
    async with await client(shop, encryption, folder, connection, model) as http:
        first = await http.post("/chats", json={"text": "run it"})
        chat = first.headers["x-chat"]
        assert "still running" in first.text
        assert "stdout" not in first.text
        woken = await http.get(f"/chats/{chat}/turn", params={"wait": 20})
        assert woken.status_code == httpx.codes.OK
        assert "event: tool_result" in woken.text
        assert "slept" in woken.text
        assert "it slept" in woken.text
        read = (await http.get(f"/chats/{chat}")).json()
        assert kinds(read)[-5:] == ["tool_call", "tool_result", "answer", "tool_result", "answer"]
        early, late = results(read)
        assert '"running":true' in early
        assert '"stdout":"slept\\n"' in late
        assert {e["id"] for e in read if e["kind"] == "tool_result"} == {"b1"}
    shown = model.seen[-1]
    assert isinstance(shown[-3], ToolMessage)
    assert isinstance(shown[-1], HumanMessage)
    assert "the result of bash, which was still running; it was called for: a slow run" in str(
        shown[-1].content
    )


async def test_a_late_result_goes_in_before_the_next_model_call_of_a_turn_still_running(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    apart = step("b1", "bash", reason="a slow run", script=SLOW, wait=False)
    waited = step("b2", "bash", reason="a slower run", script=SLOWER)
    model = Scripted(replies=[apart, waited, AIMessage(content="both ran")])
    async with await client(shop, encryption, folder, connection, model) as http:
        turn = await http.post("/chats", json={"text": "run both"})
        chat = turn.headers["x-chat"]
        assert turn.text.count("event: tool_result") == 3
        assert "event: answer" in turn.text
        assert (await http.get(f"/chats/{chat}/turn")).status_code == httpx.codes.CONFLICT
        read = (await http.get(f"/chats/{chat}")).json()
        early, slower, late = results(read)
        assert '"running":true' in early
        assert "waited" in slower
        assert "slept" in late
    assert len(model.seen) == 3
    assert "the result of bash, which was still running" in str(model.seen[-1][-1].content)


async def test_stopping_a_turn_cancels_the_calls_it_did_not_wait_for(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    waiting = Waiting()
    async with await held(shop, encryption, folder, connection, waiting) as http:
        waiting.free.set()
        turn = asyncio.create_task(http.post("/chats", json={"text": "run it"}))
        await waiting.asked.wait()
        waiting.free.clear()
        waiting.asked.clear()
        await waiting.asked.wait()
        chat = (await http.get("/chats")).json()["chats"][0]["id"]
        assert (await http.post(f"/chats/{chat}/stop")).json() == {"stopped": chat}
        assert "still running" in (await turn).text
        woken = await http.get(f"/chats/{chat}/turn", params={"wait": 4})
        assert woken.status_code == httpx.codes.CONFLICT
        (only,) = results((await http.get(f"/chats/{chat}")).json())
        assert '"running":true' in only
