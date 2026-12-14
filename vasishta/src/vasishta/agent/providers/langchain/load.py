"""Which tools the model is shown: the default ones from the start, the rest once loaded."""

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AnyMessage, ToolMessage
from langchain_core.tools import StructuredTool
from langgraph.types import Command
from pydantic import create_model

from vasishta.agent.providers.langchain.pointers import unstamped, words
from vasishta.agent.providers.langchain.window import Injected, answer, own, refused
from vasishta.agent.tools.computer_use import close, keyboard, mouse, see
from vasishta.agent.tools.kernel import load_tools
from vasishta.agent.tools.signature import SIGNATURES, Reason, malformed
from vasishta.agent.tools.world import bash, fetch, python, rest, search, web
from vasishta.world.core.refusals import Refusal, Refused

#: The world and computer use tools every chat is shown from its start; the kernel's and memory's
#: are always shown.
DEFAULT = (
    rest.NAME,
    web.NAME,
    search.NAME,
    fetch.NAME,
    python.NAME,
    bash.NAME,
    mouse.NAME,
    keyboard.NAME,
    see.NAME,
    close.NAME,
)
#: The tools a chat loads by name: every world and computer use tool past the default ones.
LOADABLE = tuple(
    one.name for one in SIGNATURES if one.traits is not None and one.name not in DEFAULT
)
#: The list load_tools shows: each loadable tool's name and the first sentence of what it does.
LISTED = "\n".join(
    f"{one.name}: {one.description.partition('. ')[0].removesuffix('.')}"
    for one in SIGNATURES
    if one.name in LOADABLE
)


def loaded(messages: list[AnyMessage]) -> set[str]:
    """Every tool this chat loaded; a refused load loaded none."""
    names: set[str] = set()
    for message in messages:
        if not isinstance(message, ToolMessage) or message.name != load_tools.NAME:
            continue
        text = unstamped(words(message.content))
        if "refusal" not in json.loads(text):
            names.update(load_tools.Loaded.model_validate_json(text).loaded)
    return names


@dataclass(frozen=True)
class LoadToolsTool:
    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = load_tools.LoadToolsCall.model_validate(own(fields))
        unknown = [name for name in call.names if name not in LOADABLE]
        if unknown:
            message = f"no tool {unknown[0]} to load; give names from: {', '.join(LOADABLE)}"
            error = Refused(Refusal.MALFORMED_CALL, message)
            return refused(given.tool_call_id, load_tools.NAME, error)
        done = load_tools.Loaded(loaded=call.names)
        return answer(given.tool_call_id, load_tools.NAME, done.model_dump_json())


class Load(AgentMiddleware[AgentState[None], None, None]):
    """Carry load_tools; before each model call leave out every loadable tool not yet loaded."""

    def __init__(self) -> None:
        super().__init__()
        shape = load_tools.LoadToolsCall
        self.tools = [
            StructuredTool.from_function(
                coroutine=LoadToolsTool().invoke,
                name=load_tools.NAME,
                description=f"{load_tools.DESCRIPTION}\n{LISTED}",
                args_schema=create_model(shape.__name__, __base__=(shape, Reason, Injected)),
                handle_validation_error=malformed,
            )
        ]

    async def awrap_model_call(
        self,
        request: ModelRequest[None],
        handler: Callable[[ModelRequest[None]], Awaitable[ModelResponse[None]]],
    ) -> ModelResponse[None]:
        shown = loaded(request.state["messages"])
        kept = [
            one
            for one in request.tools
            if isinstance(one, dict) or one.name not in LOADABLE or one.name in shown
        ]
        return await handler(request.override(tools=kept))
