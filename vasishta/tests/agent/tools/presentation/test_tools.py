"""The two presentation tools bound as every tool is, and a drawing through the chat route."""

import json

from langchain_core.messages import AIMessage

from tests.agent.providers.test_langchain import frames
from tests.conftest import Connection, Shop
from tests.world.fakes import USER, Scripted, Transaction, graph_over, host_for, signed_in
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import Tool, pauses
from vasishta.agent.tools.signature import SIGNATURES
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption

TREE = {
    "root": "page",
    "elements": {
        "page": {"type": "Card", "props": {"title": "Revenue"}, "children": ["m"]},
        "m": {"type": "Text", "props": {"text": "4,200"}},
    },
}


def bound(name: str, host: Host, connection: Connection) -> Tool:
    one = next(one for one in SIGNATURES if one.name == name)
    return Tool(host, Transaction(connection).connections, one, user_id=USER)


async def test_components_lists_and_matches_through_the_binding(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    host = host_for(shop.app, encryption)
    tool = bound("components", host, connection)
    text, shown = await tool.invoke(reason="what can I draw")
    listing = json.loads(text)
    assert shown == {"outcome": "answered", "status": None}
    assert listing["count"] == len(listing["components"]) > 20
    assert set(listing["components"][0]) == {"name", "description"}
    # Words match names and descriptions; five at most, never the whole list.
    text, shown = await tool.invoke(reason="a chart", query="bar chart")
    hits = json.loads(text)
    assert hits["components"][0]["name"] == "BarGraph"
    assert hits["components"][0]["props"]["type"] == "object"
    assert hits["components"][0]["children"] is False
    assert hits["count"] == len(hits["components"]) <= 5
    assert "listing" not in hits


async def test_render_acknowledges_the_tree(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    host = host_for(shop.app, encryption)
    tool = bound("render", host, connection)
    text, shown = await tool.invoke(reason="show the total", **TREE)
    went = {"outcome": "answered", "status": None}
    assert (json.loads(text), shown) == ({"elements": 2}, went)


def test_neither_tool_crosses_the_gate() -> None:
    assert [one.traits for one in SIGNATURES if one.name in ("components", "render")] == [
        None,
        None,
    ]


async def test_a_drawing_rides_the_call_through_the_chat_and_its_replay(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    """The chat streams the call with its spec; the kept chat replays it, so it is redrawn."""
    host = host_for(shop.app, encryption)
    args = {"reason": "show the total", **TREE}
    call = {"id": "c1", "name": "render", "args": args}
    replies = [AIMessage(content="", tool_calls=[call]), AIMessage(content="drawn above")]
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=replies), kept)
    app = application(host, connections, graph)
    client = await signed_in(app)
    opened = await client.post("/chats", json={"text": "show me revenue"})
    seen = frames(opened.text)
    assert [k for k, _ in seen] == ["tool_call", "tool_result", "text", "answer"]
    assert seen[0][1]["call"] == {"reason": "show the total", **TREE}
    pointer, result = str(seen[1][1]["result"]).split("\n", 1)
    assert (pointer[:8], len(pointer), json.loads(result)) == ("[result#", 21, {"elements": 2})
    replayed = (await client.get(f"/chats/{opened.headers['x-chat']}")).json()
    calls = [event for event in replayed if event["kind"] == "tool_call"]
    assert [(c["name"], c["call"]["root"]) for c in calls] == [("render", "page")]
    assert calls[0]["call"]["elements"] == TREE["elements"]
