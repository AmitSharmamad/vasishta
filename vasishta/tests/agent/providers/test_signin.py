"""A call the world refuses for a credential is held on the chat, fixed by the user, run again."""

import json
from uuid import UUID

import httpx
import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from tests.agent.providers.test_langchain import frames
from tests.conftest import Connection, Shop
from tests.world.fakes import Outcomes, Scripted, Transaction, graph_over, host_for, signed_in
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.signin import NOT_RUN, SignIn
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.host import Host
from vasishta.pointers import bare, named
from vasishta.world.security.encryption import Encryption


@pytest.fixture
def host(shop: Shop, encryption: Encryption) -> Host:
    return host_for(shop.app, encryption, Outcomes())


def rest_call(call_id: str, doc: str, service: str = "shop") -> AIMessage:
    """A call on the shop citing the fetch result its documentation was read in."""
    args = {
        "reason": "look",
        "citations": [named("result", doc)],
        "service": service,
        "method": "GET",
        "endpoint": "/me",
    }
    return AIMessage(content="", tool_calls=[{"id": call_id, "name": "rest", "args": args}])


async def read_docs(client: httpx.AsyncClient, model: Scripted) -> tuple[str, str]:
    """One turn that reads the shop's documentation: the chat opened, and the fetch's pointer."""
    read = {"reason": "read the shop", "service": "shop", "keys": ["GET /x"]}
    fetch = AIMessage(content="", tool_calls=[{"id": "f0", "name": "fetch", "args": read}])
    model.replies.extend([fetch, AIMessage(content="read")])
    opened = await client.post("/chats", json={"text": "read the shop"})
    told = [data for kind, data in frames(opened.text) if kind == "tool_result"]
    stamp = str(told[0]["result"]).split("\n", 1)[0].strip("[]")
    return opened.headers["x-chat"], bare(stamp)


async def chat(host: Host, connection: Connection, model: Scripted) -> httpx.AsyncClient:
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens), SignIn()]
    graph = graph_over(host, connections, model, kept)
    app = application(host, connections, graph)
    return await signed_in(app)


async def forget(connection: Connection) -> None:
    await connection.execute("DELETE FROM world.credentials")


async def test_the_held_call_runs_once_the_user_connects_and_the_model_sees_only_the_result(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    await forget(connection)
    model = Scripted(replies=[])
    client = await chat(host, connection, model)
    chat_id, doc = await read_docs(client, model)
    model.replies.extend([rest_call("c1", doc), AIMessage(content="done")])
    opened = await client.post(f"/chats/{chat_id}", json={"text": "who am i on the shop"})
    seen = frames(opened.text)
    assert [kind for kind, _ in seen] == ["tool_call", "signin"]
    assert seen[0][1]["call"] == rest_call("c1", doc).tool_calls[0]["args"]
    assert seen[1][1] == {
        "kind": "signin",
        "service": "shop",
        "refusal": "credential_missing",
        "message": "no credential for this user",
    }
    held = (await client.get(f"/chats/{chat_id}")).json()
    assert held[-1]["kind"] == "signin"
    assert (await client.put("/credentials/shop", json={"value": "ghp_abc"})).status_code == 200
    resumed = await client.post(f"/chats/{chat_id}", json={"approve": True})
    seen = frames(resumed.text)
    assert [kind for kind, _ in seen] == ["tool_result", "text", "answer"]
    _, result = str(seen[0][1]["result"]).split("\n", 1)
    assert json.loads(result)["status"] == 201
    told = [m for m in model.seen[-1] if isinstance(m, ToolMessage)]
    assert [m.tool_call_id for m in told] == ["f0", "c1"]
    assert "refusal" not in str(told[1].content)


async def test_two_calls_held_on_one_sign_in_both_run_once_the_user_connects(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    await forget(connection)
    model = Scripted(replies=[])
    client = await chat(host, connection, model)
    chat_id, doc = await read_docs(client, model)
    both = AIMessage(
        content="", tool_calls=rest_call("c1", doc).tool_calls + rest_call("c2", doc).tool_calls
    )
    model.replies.extend([both, AIMessage(content="both done")])
    opened = await client.post(f"/chats/{chat_id}", json={"text": "who am i, twice"})
    assert [kind for kind, _ in frames(opened.text)].count("signin") == 2
    await client.put("/credentials/shop", json={"value": "ghp_abc"})
    resumed = await client.post(f"/chats/{chat_id}", json={"approve": True})
    seen = frames(resumed.text)
    assert [kind for kind, _ in seen] == ["tool_result", "tool_result", "text", "answer"]
    assert all('"status":201' in str(data["result"]) for kind, data in seen[:2])


async def test_cancel_answers_the_call_as_not_run_and_the_model_goes_on(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    await forget(connection)
    model = Scripted(replies=[])
    client = await chat(host, connection, model)
    chat_id, doc = await read_docs(client, model)
    model.replies.extend([rest_call("c1", doc), AIMessage(content="then not")])
    await client.post(f"/chats/{chat_id}", json={"text": "who am i"})
    resumed = await client.post(f"/chats/{chat_id}", json={"approve": False})
    seen = frames(resumed.text)
    assert [kind for kind, _ in seen] == ["tool_result", "text", "answer"]
    assert str(seen[0][1]["result"]).endswith(NOT_RUN)
    assert str(seen[-1][1]["content"]).split("\n", 1)[1] == "then not"


async def test_words_typed_while_held_close_the_call_and_follow_it_in_the_same_turn(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    await forget(connection)
    model = Scripted(replies=[])
    client = await chat(host, connection, model)
    chat_id, doc = await read_docs(client, model)
    model.replies.extend([rest_call("c1", doc), AIMessage(content="as you say")])
    await client.post(f"/chats/{chat_id}", json={"text": "who am i"})
    typed = await client.post(f"/chats/{chat_id}", json={"text": "never mind, skip it"})
    assert str(frames(typed.text)[-1][1]["content"]).split("\n", 1)[1] == "as you say"
    tail = model.seen[-1][-2:]
    assert isinstance(tail[0], ToolMessage)
    assert str(tail[0].content).endswith(NOT_RUN)
    assert isinstance(tail[1], HumanMessage)
    assert tail[1].content == "never mind, skip it"


async def test_an_approve_that_is_still_refused_holds_again_with_the_new_refusal(
    host: Host, connection: Connection, service_id: UUID, shop: Shop
) -> None:
    del service_id
    await forget(connection)
    model = Scripted(replies=[])
    client = await chat(host, connection, model)
    chat_id, doc = await read_docs(client, model)
    model.replies.extend([rest_call("c1", doc), AIMessage(content="done")])
    opened = await client.post(f"/chats/{chat_id}", json={"text": "who am i"})
    assert frames(opened.text)[-1][1]["refusal"] == "credential_missing"
    await client.put("/credentials/shop", json={"value": "wrong"})
    for attempt in (1, 2):  # each stale approve is met by one retry, which the shop rejects
        again = frames((await client.post(f"/chats/{chat_id}", json={"approve": True})).text)
        assert [kind for kind, _ in again] == ["signin"]
        assert again[0][1]["refusal"] == "credential_rejected"
        assert len(shop.seen) == attempt
    await client.put("/credentials/shop", json={"value": "ghp_abc"})
    resumed = frames((await client.post(f"/chats/{chat_id}", json={"approve": True})).text)
    assert [kind for kind, _ in resumed] == ["tool_result", "text", "answer"]
    _, result = str(resumed[0][1]["result"]).split("\n", 1)
    assert (json.loads(result)["status"], len(shop.seen)) == (201, 3)


async def test_cancel_at_a_later_pause_closes_the_call(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    await forget(connection)
    model = Scripted(replies=[])
    client = await chat(host, connection, model)
    chat_id, doc = await read_docs(client, model)
    model.replies.extend([rest_call("c1", doc), AIMessage(content="could not")])
    await client.post(f"/chats/{chat_id}", json={"text": "who am i"})
    await client.put("/credentials/shop", json={"value": "wrong"})
    again = frames((await client.post(f"/chats/{chat_id}", json={"approve": True})).text)
    assert again[-1][1]["refusal"] == "credential_rejected"
    seen = frames((await client.post(f"/chats/{chat_id}", json={"approve": False})).text)
    assert [kind for kind, _ in seen] == ["tool_result", "text", "answer"]
    assert str(seen[0][1]["result"]).endswith(NOT_RUN)
    assert str(seen[-1][1]["content"]).split("\n", 1)[1] == "could not"


async def test_every_other_refusal_reaches_the_model_as_it_is(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    model = Scripted(replies=[])
    client = await chat(host, connection, model)
    chat_id, doc = await read_docs(client, model)
    model.replies.extend([rest_call("c1", doc, service="nowhere"), AIMessage(content="no such")])
    opened = await client.post(f"/chats/{chat_id}", json={"text": "call nowhere"})
    seen = frames(opened.text)
    assert [kind for kind, _ in seen] == ["tool_call", "tool_result", "text", "answer"]
    assert "unknown_service" in str(seen[1][1]["result"])
    waiting = await client.post(f"/chats/{chat_id}", json={"approve": True})
    assert (waiting.status_code, waiting.json()["refusal"]) == (409, "not_live")
