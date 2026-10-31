"""A chat kept by the saver is listed and read back as the events it was made of."""

import json
from pathlib import Path
from uuid import UUID

import httpx
from langchain_core.messages import AIMessage, HumanMessage
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

from tests.conftest import Connection, Shop
from tests.world.fakes import (
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    signed_in,
)
from tests.world.fakes import (
    step as call,
)
from vasishta.agent.http.chat import folded, replayed
from vasishta.agent.http.events import ShownMemories
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.pointers import bare, shown
from vasishta.world.security.encryption import Encryption


async def saved(connection: Connection) -> AsyncPostgresSaver:
    """The Postgres checkpointer on the test's connection, so the listing reads what it writes.

    Its tables are made in the agent schema inside the test's transaction. The saver's own setup
    builds its indexes concurrently, which no transaction allows, so its migrations run here with
    that word dropped. It shares the one connection with the world's queries, so it writes in
    savepoints rather than pipeline mode, which needs the connection idle.
    """
    await connection.execute("SET LOCAL search_path TO agent, public")
    saver = AsyncPostgresSaver(connection)
    saver.supports_pipeline = False
    for migration in saver.MIGRATIONS:
        await connection.execute(migration.replace("CONCURRENTLY", ""))
    return saver


async def client(
    shop: Shop,
    encryption: Encryption,
    folder: Path,
    connection: Connection,
    replies: list[AIMessage],
) -> httpx.AsyncClient:
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=replies), kept, await saved(connection))
    app = application(host, connections, graph)
    return await signed_in(app)


async def test_chats_are_listed_newest_first_and_read_back_as_events(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    replies = [AIMessage(content="hello"), AIMessage(content="again"), AIMessage(content="other")]
    async with await client(shop, encryption, folder, connection, replies) as http:
        empty = (await http.get("/chats")).json()
        assert empty == {"count": 0, "total": 0, "offset": 0, "chats": []}
        first = (await http.post("/chats", json={"text": "hi there"})).headers["x-chat"]
        await http.post(f"/chats/{first}", json={"text": "and again"})
        second = (await http.post("/chats", json={"text": "another chat"})).headers["x-chat"]
        listed = (await http.get("/chats")).json()["chats"]
        assert [(row["id"], row["name"]) for row in listed] == [
            (second, "another chat"),
            (first, "hi there"),
        ]
        assert listed[0]["at"] >= listed[1]["at"]
        paged = (await http.get("/chats?offset=1&limit=1")).json()
        assert (paged["count"], paged["total"], paged["offset"]) == (1, 2, 1)
        assert [row["id"] for row in paged["chats"]] == [first]
        assert (await http.get("/chats?limit=0")).status_code == 422
        read = (await http.get(f"/chats/{first}")).json()
        stamps = [e["content"].split("\n", 1)[0] for e in read]
        assert [s.strip("[]").partition("#")[0] for s in stamps] == ["user", "answer"] * 2
        assert len({bare(s.strip("[]")) for s in stamps}) == 4
        assert [(e["kind"], e["content"].split("\n", 1)[1]) for e in read] == [
            ("message", "hi there"),
            ("answer", "hello"),
            ("message", "and again"),
            ("answer", "again"),
        ]
        missing = await http.get("/chats/nothing")
        assert (missing.status_code, missing.json()["refusal"]) == (422, "malformed_call")
        other = await http.post("/chats", json={"text": "hi", "model": "nothing"})
        assert (other.status_code, other.json()["refusal"]) == (422, "malformed_call")


async def test_a_turn_tells_its_reasoning_its_tokens_and_its_failure(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection
) -> None:
    thought = AIMessage(
        content="hello",
        additional_kwargs={"reasoning_content": "a greeting back"},
        usage_metadata={
            "input_tokens": 12,
            "output_tokens": 3,
            "total_tokens": 15,
            "input_token_details": {"cache_read": 4},
        },
    )
    async with await client(shop, encryption, folder, connection, [thought]) as http:
        first = await http.post("/chats", json={"text": "hi"})
        kinds = [
            line.removeprefix("event: ")
            for line in first.text.splitlines()
            if line.startswith("event: ")
        ]
        assert "thinking" in kinds
        assert kinds[-2:] == ["answer", "usage"] or kinds[-2:] == ["usage", "answer"]
        assert '"input":12,"output":3,"cached":4' in first.text
        assert "a greeting back" in first.text
        second = await http.post("/chats", json={"text": "again"})
        assert "event: error" in second.text
        assert "IndexError" in second.text
        told = (await http.get("/instructions")).text
        assert len(told) > 100


async def handed_off(http: httpx.AsyncClient, model: Scripted) -> tuple[str, str, str]:
    """One chat reads the shop's docs and asks it citing them; a new chat carries the answer."""
    read = call("f0", "fetch", reason="read the shop", service="shop", keys=["GET /x"])
    model.replies.extend([read, AIMessage(content="read")])
    before = (await http.post("/chats", json={"text": "read"})).headers["x-chat"]
    told = (await http.get(f"/chats/{before}")).json()
    doc = next(
        bare(e["result"].split("\n", 1)[0].strip("[]")) for e in told if e["kind"] == "tool_result"
    )
    ask = {"citations": [f"result#{doc}"], "service": "shop", "method": "GET", "endpoint": "/x"}
    model.replies.extend([call("c1", "rest", reason="ask the shop", **ask), AIMessage("asked")])
    await http.post(f"/chats/{before}", json={"text": "ask"})
    told = (await http.get(f"/chats/{before}")).json()
    results = [e for e in told if e["kind"] == "tool_result" and e["name"] == "rest"]
    name = results[0]["result"].split("\n", 1)[0].strip("[]")
    begin = call(
        "n1", "new", reason="done here", brief="the shop answered; next, the bill", pointers=[name]
    )
    look = call("r1", "read", reason="the shop's answer", pointer=name)
    model.replies.extend([begin, AIMessage(content="continued"), look, AIMessage(content="read")])
    moved = (await http.post(f"/chats/{before}", json={"text": "move on"})).text
    blocks = moved.strip().split("\n\n")
    kinds = [block.split("\n", 1)[0].removeprefix("event: ") for block in blocks]
    assert kinds.index("continued") < kinds.index("tool_result", kinds.index("continued"))
    assert kinds[-1] == "answer"
    frames = [block for block in blocks if block.startswith("event: continued")]
    handed = json.loads(frames[0].split("\n", 1)[1].removeprefix("data: "))
    assert (handed["brief"], handed["text"]) == ("the shop answered; next, the bill", "move on")
    return before, handed["chat"], name


async def test_a_turn_that_starts_a_new_chat_hands_off_and_the_new_chat_opens_on_it(
    shop: Shop, encryption: Encryption, folder: Path, connection: Connection, service_id: UUID
) -> None:
    del service_id
    host = host_for(shop.app, encryption, Outcomes(), files=folder)
    connections = Transaction(connection).connections
    model = Scripted(replies=[])
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, model, kept, await saved(connection))
    app = application(host, connections, graph)
    async with await signed_in(app) as http:
        before, after, name = await handed_off(http, model)
        assert len(after) == 12
        fresh = (await http.get(f"/chats/{after}")).json()
        assert fresh[0]["kind"] == "opening"
        assert (fresh[0]["chat"], fresh[0]["brief"]) == (
            before,
            "the shop answered; next, the bill",
        )
        assert [(p["pointer"], p["tool"], p["reason"]) for p in fresh[0]["pointers"]] == [
            (shown("result", bare(name)), "rest", "ask the shop")
        ]
        ended = (await http.get(f"/chats/{before}")).json()[-1]
        assert (ended["kind"], ended["chat"], ended["text"]) == ("continued", after, "move on")
        assert [e["kind"] for e in fresh][:3] == ["opening", "message", "tool_call"]
        read = next(e for e in fresh if e["kind"] == "tool_result")
        assert "201" in read["result"]


def test_the_gates_work_is_one_custom_item_and_rides_the_replay_before_its_reply() -> None:
    row = {
        "id": "a5191c7c3ca7",
        "kind": "procedure",
        "body": "set up a service",
        "answer": "steers",
        "strength": 0.9,
        "injected": True,
    }
    (event,) = folded("custom", {"kind": "shown_memories", "memories": [row]})
    assert isinstance(event, ShownMemories)
    assert event.memories[0].id == "a5191c7c3ca7"
    assert folded("custom", {"kind": "other"}) == []
    assert folded("custom", {"kind": "shown_memories", "memories": []}) == []
    messages = [HumanMessage("hi"), AIMessage(content="hello", id="r1")]
    kinds = [e.kind for e in replayed("c1", messages, {"r1": [row]})]
    assert kinds == ["message", "shown_memories", "answer"]
    assert [e.kind for e in replayed("c1", messages)] == ["message", "answer"]
