"""The cache marks on Claude's requests: a call pays in full only for what is new in the chat."""

from collections.abc import Awaitable, Callable

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_anthropic import ChatAnthropic
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage

from vasishta.agent.providers.langchain.pointers import used

#: Claude keeps a request up to each block that carries this, for five minutes after its last use.
MARK = {"type": "ephemeral"}


def as_blocks(message: AnyMessage) -> AnyMessage:
    """A user's message or a result as blocks, marked or not, so it reads the same on every call."""
    if isinstance(message, AIMessage) or not isinstance(message.content, str):
        return message
    return message.model_copy(update={"content": [{"type": "text", "text": message.content}]})


def with_mark(message: AnyMessage) -> AnyMessage:
    """The message with the mark on its last block."""
    blocks = message.content
    last = blocks[-1]
    assert isinstance(last, dict)  # as_blocks made it one
    return message.model_copy(update={"content": [*blocks[:-1], {**last, "cache_control": MARK}]})


def places(messages: list[AnyMessage], saved: list[AnyMessage]) -> set[int]:
    """Where the marks go: the user's latest message, and the last one before the fill line.

    The turn's memories follow the first and are gone next turn; the fill line is always new.
    """
    asked = next(m.id for m in reversed(saved) if isinstance(m, HumanMessage))
    end = len(messages) if used(saved) is None else len(messages) - 1
    given = [i for i in range(end) if not isinstance(messages[i], AIMessage)]
    return {given[-1], *(i for i in given if messages[i].id == asked)}


def marked(messages: list[AnyMessage], saved: list[AnyMessage]) -> list[AnyMessage]:
    """The messages as Claude is sent them, the two marks in place."""
    marks = places(messages, saved)
    blocks = [as_blocks(message) for message in messages]
    return [with_mark(one) if i in marks else one for i, one in enumerate(blocks)]


class Cached(AgentMiddleware[AgentState[None], None, None]):
    """Mark what the next call can read from the cache; last, since the others rewrite messages."""

    async def awrap_model_call(
        self,
        request: ModelRequest[None],
        handler: Callable[[ModelRequest[None]], Awaitable[ModelResponse[None]]],
    ) -> ModelResponse[None]:
        if not isinstance(request.model, ChatAnthropic):
            return await handler(request)
        messages = marked(request.messages, request.state["messages"])
        return await handler(request.override(messages=messages))
