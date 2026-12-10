"""Load tools: a chat is shown the default tools until it loads more, and a bad name loads none."""

import json
from dataclasses import dataclass, field

from langchain.agents.middleware import AgentState
from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, AnyMessage, ToolMessage
from langchain_core.tools import BaseTool, StructuredTool
from langgraph.types import Command

from tests.world.fakes import Scripted
from vasishta.agent.providers.langchain.load import (
    DEFAULT,
    LOADABLE,
    Load,
    LoadToolsTool,
)
from vasishta.agent.tools.kernel import load_tools
from vasishta.agent.tools.signature import SIGNATURES


async def idle() -> str:
    """What a stand-in tool answers; the middleware never runs it."""
    return ""


@dataclass
class Shown:
    """The tool names each model call was given."""

    calls: list[list[str]] = field(default_factory=list)

    async def answer(self, request: ModelRequest[None]) -> ModelResponse[None]:
        self.calls.append([one.name for one in request.tools if isinstance(one, BaseTool)])
        return ModelResponse(result=[AIMessage("")])


def stand_ins() -> list[BaseTool | dict[str, object]]:
    """One tool of each name the agent has, the kernel's own among them."""
    names = [one.name for one in SIGNATURES] + ["fold", load_tools.NAME]
    return [
        StructuredTool.from_function(coroutine=idle, name=name, description=name) for name in names
    ]


def load_answer(text: str) -> ToolMessage:
    return ToolMessage(text, tool_call_id="c1", name=load_tools.NAME)


async def shown_after(messages: list[AnyMessage]) -> list[str]:
    seen = Shown()
    request = ModelRequest(
        model=Scripted(replies=[]),
        messages=messages,
        tools=stand_ins(),
        state=AgentState(messages=messages),
    )
    await Load().awrap_model_call(request, seen.answer)
    return seen.calls[0]


async def test_a_new_chat_is_shown_the_default_kernel_and_memory_tools_only() -> None:
    shown = await shown_after([])
    assert set(DEFAULT) <= set(shown)
    assert {"remember", "recall", "fold", load_tools.NAME} <= set(shown)
    assert not set(LOADABLE) & set(shown)


async def test_a_loaded_tool_is_shown_from_then_on_and_no_other() -> None:
    shown = await shown_after([load_answer(json.dumps({"loaded": ["grpc", "schedule"]}))])
    assert {"grpc", "schedule"} <= set(shown)
    assert "graphql" not in shown


async def test_a_refused_load_loads_nothing() -> None:
    refusal = json.dumps({"refusal": "malformed_call", "message": "no tool"})
    shown = await shown_after([load_answer(refusal)])
    assert not set(LOADABLE) & set(shown)


async def test_an_unknown_or_default_name_is_refused_and_a_loadable_one_is_loaded() -> None:
    tool = LoadToolsTool()
    for names, key in (
        (["grpc", "teleport"], "refusal"),
        (["rest"], "refusal"),
        (["grpc"], "loaded"),
    ):
        done = await tool.invoke(names=names, reason="r", messages=[], tool_call_id="c1")
        assert isinstance(done, Command)
        assert done.update is not None
        assert key in json.loads(done.update["messages"][0].content)


def test_every_loadable_tool_is_listed_and_none_is_a_default_one() -> None:
    description = Load().tools[0].description
    assert all(f"\n{name}: " in description for name in LOADABLE)
    assert not set(LOADABLE) & set(DEFAULT)
