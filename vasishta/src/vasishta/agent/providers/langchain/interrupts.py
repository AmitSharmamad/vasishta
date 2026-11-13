"""Interrupts in LangChain's loop: a call not waited on runs apart, and its result is taken in."""

from collections.abc import Awaitable, Callable, Coroutine
from dataclasses import dataclass

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ModelRequest, ModelResponse, ToolCallRequest
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langgraph.config import get_config
from langgraph.runtime import Runtime
from langgraph.types import Command
from pydantic import BaseModel
from pydantic_core import to_json

from vasishta.agent.providers.langchain.citations import BY_NAME, split
from vasishta.agent.providers.langchain.pointers import calls, marked, pruned, stamp, unstamp, words
from vasishta.agent.providers.langchain.tools import ANSWERED

#: The key a turn's config carries its arrivals under; a run with none waits on every call.
ARRIVALS = "arrivals"
#: The node whose updates carry what was taken into the chat: LangChain names a hook's node so.
TAKEN = "Interrupts.before_model"
#: What a tool call answers, as LangChain's loop takes it.
Answer = ToolMessage | Command[object]
#: What arrives for a chat while its turn runs: a late result, or a message of the user's.
Arrived = HumanMessage | ToolMessage


@dataclass(frozen=True)
class Arrivals:
    """What a turn lends its calls: where one runs apart, and where what has arrived is taken."""

    apart: Callable[[Coroutine[object, object, ToolMessage]], None]
    taken: Callable[[], list[Arrived]]


class Running(BaseModel):
    """What a call not waited on is answered with at once."""

    model_config = {"frozen": True}

    running: bool = True
    message: str = "still running; its result will reach you on its own when the run ends"


def carrying(config: RunnableConfig, lent: Arrivals) -> RunnableConfig:
    """The config with the turn's arrivals on it, read where a call is made."""
    config["configurable"][ARRIVALS] = lent
    return config


def lent() -> Arrivals | None:
    """The running turn's arrivals, read where a tool or a hook runs; none on a run without."""
    found = get_config()["configurable"].get(ARRIVALS)
    return found if isinstance(found, Arrivals) else None


async def late(work: Awaitable[Answer]) -> ToolMessage:
    """The result of a call that was not waited on, named afresh as its run ends."""
    result = await work
    assert isinstance(result, ToolMessage)  # a tool that lasts answers a message, never an update
    return marked(result)


def told(message: ToolMessage, saved: list[AnyMessage]) -> HumanMessage:
    """A late result as an ordinary message: its pointer, the call it answers, then the result."""
    call = calls(saved)[message.tool_call_id]
    name, text = unstamp(words(message.content))
    assert name is not None  # `late` named it
    about = f"the result of {call['name']}, which was still running; it was called for: "
    return HumanMessage(stamp("result", name, f"{about}{call['args'].get('reason', '')}\n{text}"))


def made(message: AnyMessage) -> set[str]:
    """The calls a message makes: a reply's, by id; any other message makes none."""
    made_by = message.tool_calls if isinstance(message, AIMessage) else []
    return {str(call["id"]) for call in made_by}


def trimmed(message: AnyMessage, answered: set[str]) -> AnyMessage | None:
    """A reply without the calls no result answers in place; none when nothing of it remains."""
    return pruned(message, made(message) - answered) if isinstance(message, AIMessage) else message


def readable(messages: list[AnyMessage], saved: list[AnyMessage]) -> list[AnyMessage]:
    """The messages as a model can take them.

    A late result reads as an ordinary message; a call with no result in its place is left out.
    """
    out: list[AnyMessage] = []
    waited: set[str] = set()
    answered: set[str] = set()
    for message in messages:
        if isinstance(message, ToolMessage) and message.tool_call_id in waited:
            waited.discard(message.tool_call_id)
            answered.add(message.tool_call_id)
            out.append(message)
        elif isinstance(message, ToolMessage):
            out.append(told(message, saved))
        else:
            waited = made(message)
            out.append(message)
    kept = [trimmed(message, answered) for message in out]
    return [message for message in kept if message is not None]


class Interrupts(AgentMiddleware[AgentState[None], None, None]):
    """A call not waited on runs apart; what arrived is taken in before the model thinks."""

    async def abefore_model(
        self, state: AgentState[None], runtime: Runtime[None]
    ) -> dict[str, object] | None:
        del state, runtime
        turn = lent()
        taken = turn.taken() if turn is not None else []
        return {"messages": taken} if taken else None

    async def awrap_model_call(
        self,
        request: ModelRequest[None],
        handler: Callable[[ModelRequest[None]], Awaitable[ModelResponse[None]]],
    ) -> ModelResponse[None]:
        seen = readable(request.messages, request.state["messages"])
        return await handler(request.override(messages=seen))

    async def awrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Callable[[ToolCallRequest], Awaitable[Answer]],
    ) -> Answer:
        turn = lent()
        call = request.tool_call
        asked = split(BY_NAME.get(str(call["name"])), dict(call["args"]))
        if turn is None or asked is None or asked.wait:
            return await handler(request)
        turn.apart(late(handler(request)))
        return ToolMessage(
            to_json(Running()).decode(),
            tool_call_id=str(call["id"]),
            name=str(call["name"]),
            artifact={"outcome": ANSWERED, "status": None},
        )
