"""A picture see kept goes in as an image to a model that reads pictures, else as a sentence."""

import json
from pathlib import Path

from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall

from tests.conftest import Connection
from tests.world.fakes import USER, Embedder, Scripted, Transaction, graph_over, host_for
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pictures import LEFT_OUT, SHOWN, Pictured, Pictures
from vasishta.world.security.encryption import Encryption


async def test_a_picture_goes_in_as_an_image_or_as_a_sentence(
    encryption: Encryption, folder: Path
) -> None:
    host = host_for(Embedder().app, encryption, files=folder)
    (folder / "seen.png").write_bytes(b"\x89PNG")
    text = "[result#9801971717c5]\n" + json.dumps({"window": "plan", "picture": "/files/seen.png"})
    seen = ToolMessage(text, tool_call_id="s1", name="see")
    pictured = Pictured(host.config)
    shown, pictures = await pictured.message(seen, reads=True)
    assert shown is seen
    image = {"type": "image", "base64": "iVBORw==", "mime_type": "image/png"}
    assert pictures == [HumanMessage(content=[{"type": "text", "text": SHOWN}, image])]
    told, none = await pictured.message(seen, reads=False)
    assert told.content == f"{text}\n{LEFT_OUT}"
    assert none == []
    other = ToolMessage(json.dumps({"picture": "/files/seen.png"}), tool_call_id="m1", name="mouse")
    assert await pictured.message(other, reads=True) == (other, [])


async def test_a_picture_goes_in_after_the_last_result_of_its_turn(
    encryption: Encryption, connection: Connection, folder: Path
) -> None:
    host = host_for(Embedder().app, encryption, files=folder)
    (folder / "seen.png").write_bytes(b"\x89PNG")
    calls = [ToolCall(id=one, name=name, args={}) for one, name in (("s1", "see"), ("m1", "mouse"))]
    asked: list[AnyMessage | dict[str, object]] = [
        HumanMessage("look"),
        AIMessage(content="", tool_calls=calls),
        ToolMessage(json.dumps({"picture": "/files/seen.png"}), tool_call_id="s1", name="see"),
        ToolMessage("{}", tool_call_id="m1", name="mouse"),
        HumanMessage("and?"),
    ]
    model = Scripted(replies=[AIMessage(content="seen")], profile={"image_inputs": True})
    graph = graph_over(host, Transaction(connection).connections, model, [Pictures(host.config)])
    config = config_for("p1", USER)
    await graph.ainvoke(InputAgentState(messages=asked), config)
    kinds = [message.type for message in model.seen[0]]
    assert kinds == ["system", "human", "ai", "tool", "tool", "human", "human"]
    assert SHOWN in str(model.seen[0][5].content)
    kept = (await graph.aget_state(config)).values["messages"]
    assert SHOWN not in str(kept)
