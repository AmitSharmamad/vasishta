"""Pointers in LangChain's loop: every message stamped, the folded hidden, the fill told."""

import json
from collections.abc import Awaitable, Callable, Sequence

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ModelRequest, ModelResponse, ToolCallRequest
from langchain_core.messages import AIMessage, AnyMessage, BaseMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall
from langgraph.types import Command

from vasishta.agent.tools.kernel import fold, new, unfold
from vasishta.kernel.pointers import Fold
from vasishta.pointers import HEX, KINDS, SEP, SHORT, bare, named, pointer
from vasishta.world.core.refusals import Refusal, Refused

#: The name an event's message goes by: it answers no call, and its pointer is event#hash.
EVENT = "event"


def stamp(kind: str, name: str, text: str) -> str:
    """A message carries its pointer on its first line, in brackets; its text sits under it."""
    return f"[{named(kind, name)}]\n{text}"


def unstamp(text: str) -> tuple[str | None, str]:
    """The hash off the stamp line and the text under it; none when the first line is no stamp."""
    first, _, rest = text.partition("\n")
    kind, sep, name = first.removeprefix("[").removesuffix("]").partition(SEP)
    bracketed = first.startswith("[") and first.endswith("]") and sep == SEP
    if bracketed and kind in KINDS and len(name) == SHORT and set(name) <= HEX:
        return name, rest
    return None, text


def kind_of(message: AnyMessage) -> str:
    """What a message's pointer names: the user's words, an answer, a result, or a fold's block."""
    if isinstance(message, HumanMessage | AIMessage):
        return "user" if isinstance(message, HumanMessage) else "answer"
    if message.name == EVENT:
        return EVENT
    return "fold" if message.name == fold.NAME else "result"


def words(content: str | list[str | dict[str, object]]) -> str:
    """The text of a message, whose content is a string or blocks of which some are text."""
    if isinstance(content, str):
        return content
    return "".join(
        str(block["text"]) if isinstance(block, dict) and block.get("type") == "text" else ""
        for block in content
    )


def heard(text: str) -> HumanMessage:
    """The user's message as saved: a fresh pointer, then their words."""
    return HumanMessage(stamp("user", pointer(), text))


def answered(reply: AIMessage) -> AIMessage:
    """The model's reply as saved: a fresh pointer before its words, whatever it wrote first."""
    head = stamp("answer", pointer(), "")
    content = reply.content
    if isinstance(content, str):
        return reply.model_copy(update={"content": head + content})
    texts = [b for b in content if isinstance(b, dict) and b.get("type") == "text"]
    if not texts:
        return reply.model_copy(update={"content": [*content, {"type": "text", "text": head}]})
    first = {**texts[0], "text": head + str(texts[0]["text"])}
    blocks = [first if b is texts[0] else b for b in content]
    return reply.model_copy(update={"content": blocks})


def calls(messages: list[AnyMessage]) -> dict[str, ToolCall]:
    made = [c for m in messages if isinstance(m, AIMessage) for c in m.tool_calls]
    return {call["id"]: call for call in made if call["id"] is not None}


def results(messages: list[AnyMessage]) -> list[tuple[str, AnyMessage]]:
    """Every stamped message in order, with its pointer: the user's, the model's, the tools'."""
    named = [(unstamp(words(m.content))[0], m) for m in messages]
    return [(name, m) for name, m in named if name is not None]


def unstamped(text: str) -> str:
    """The words under every stamp line at the top, however many were written there."""
    name, rest = unstamp(text)
    while name is not None:
        name, rest = unstamp(rest)
    return rest


def spoken(message: AIMessage) -> AIMessage:
    """An earlier answer as the model is shown it: its words alone, with no stamp to imitate."""
    content = message.content
    if isinstance(content, str):
        return message.model_copy(update={"content": unstamped(content)})
    texts = [b for b in content if isinstance(b, dict) and b.get("type") == "text"]
    blocks = [{**b, "text": unstamped(str(b["text"]))} if b in texts else b for b in content]
    return message.model_copy(update={"content": blocks})


def in_view(covering: dict[str, str], name: str) -> str | None:
    """The block that stands for a result in the model's view: the outermost one over it."""
    block = covering.get(name)
    while block is not None and block in covering:
        block = covering[block]
    return block


def whole(messages: list[AnyMessage]) -> dict[str, str]:
    """Each result the model sees whole, by pointer, with the tool it came from."""
    found = results(messages)
    gone = fold.hidden([name for name, _ in found], folds(messages))
    return {n: str(m.name) for n, m in found if isinstance(m, ToolMessage) and n not in gone}


def about(message: AnyMessage, by_id: dict[str, ToolCall]) -> tuple[str, str]:
    """A message's source and the line standing for it: tool and reason, or the first line."""
    if isinstance(message, ToolMessage) and message.name != EVENT:
        call = by_id[message.tool_call_id]
        return str(call["name"]), str(call["args"].get("reason", ""))
    return kind_of(message), unstamp(words(message.content))[1].partition("\n")[0]


def table(messages: list[AnyMessage], folds: list[Fold]) -> str:
    """Every message in order: pointer, whose, line, size, and the block hiding a result."""
    by_id = calls(messages)
    found = results(messages)
    order = [name for name, _ in found]
    foldable = {name for name, message in found if isinstance(message, ToolMessage)}
    covering = {
        name: one.block for one in folds for name in fold.hidden(order, [one]) if name in foldable
    }
    rows = []
    for name, message in found:
        tool, reason = about(message, by_id)
        block = in_view(covering, name)
        rows.append(
            {
                "pointer": named(kind_of(message), name),
                "tool": tool,
                "reason": reason,
                "chars": len(unstamp(words(message.content))[1]),
                "block": None if block is None else named("fold", block),
            }
        )
    return json.dumps(rows)


MILLION = 1_000_000


def tokens(count: int) -> str:
    """A token count as the model reads it: 42k, 1.2m."""
    return f"{count / MILLION:.1f}m" if count >= MILLION else f"{round(count / 1000)}k"


def used(messages: list[AnyMessage]) -> int | None:
    """What the model's last call weighed, read plus written; none before the first call."""
    for message in reversed(messages):
        if isinstance(message, AIMessage) and message.usage_metadata:
            counted = message.usage_metadata
            return counted["input_tokens"] + counted["output_tokens"]
    return None


def fill(count: int, window: int) -> str:
    return f"ctx window: {tokens(count)}/{tokens(window)}"


def folds(messages: list[AnyMessage]) -> list[Fold]:
    """The folds in force, read from the chat: fold replies add one, unfold replies remove one."""
    kept: list[Fold] = []
    for name, message in results(messages):
        try:
            body = json.loads(unstamp(words(message.content))[1])
        except ValueError:
            continue
        if not isinstance(body, dict):
            continue
        if message.name == fold.NAME and "first" in body:
            row = Fold(first=body["first"], last=body["last"], block=name, reason=body["reason"])
            kept.append(row)
        elif message.name == unfold.NAME and "block" in body:
            kept = [one for one in kept if one.block != bare(str(body["block"]))]
    return kept


def begun(messages: Sequence[BaseMessage]) -> list[tuple[dict[str, object], str]]:
    """What each `new` result of the last turn opened, with the message that turn answered."""
    last = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=-1)
    asked = unstamp(words(messages[last].content))[1] if last >= 0 else ""
    found = []
    for message in messages[last + 1 :]:
        if isinstance(message, ToolMessage) and message.name == new.NAME:
            body = json.loads(unstamp(words(message.content))[1])
            if isinstance(body, dict) and "chat" in body:
                found.append((body, asked))
    return found


def marked(result: ToolMessage) -> ToolMessage:
    """A fresh pointer on a reply; one that already carries its pointer, a fold's, keeps it."""
    name, text = unstamp(words(result.content))
    fresh = {"content": stamp(kind_of(result), pointer(), text)}
    return result if name is not None else result.model_copy(update=fresh)


def stamped(result: ToolMessage | Command[object]) -> ToolMessage | Command[object]:
    """Whatever a tool answered, named; a state update's messages the same way."""
    if isinstance(result, ToolMessage):
        return marked(result)
    if result.update is None:
        return result
    update = dict(result.update)
    replies = update["messages"]
    update["messages"] = [marked(m) if isinstance(m, ToolMessage) else m for m in replies]
    return Command(update=update)


def pruned(message: AIMessage, covered: set[str]) -> AIMessage | None:
    """The model message without its hidden calls; none when nothing of it remains."""
    kept = [call for call in message.tool_calls if call["id"] not in covered]
    if len(kept) == len(message.tool_calls):
        return message
    content = message.content
    if isinstance(content, list):
        content = [b for b in content if not (isinstance(b, dict) and b.get("id") in covered)]
    if not kept and not words(content).strip():
        return None
    return message.model_copy(update={"tool_calls": kept, "content": content})


def shown(messages: list[AnyMessage], gone: set[str]) -> list[AnyMessage]:
    """What the model sees: hidden results left out, their calls pruned, its answers unstamped."""
    answers = [(name, one) for name, one in results(messages) if isinstance(one, ToolMessage)]
    hidden = {one.tool_call_id for name, one in answers if name in gone}
    # A call answered twice, at once and when its run ended, keeps its place while either shows.
    covered = hidden - {one.tool_call_id for name, one in answers if name not in gone}
    out: list[AnyMessage] = []
    for message in messages:
        if isinstance(message, ToolMessage) and unstamp(words(message.content))[0] in gone:
            continue
        remaining = pruned(message, covered) if isinstance(message, AIMessage) else message
        if isinstance(remaining, AIMessage):
            out.append(spoken(remaining))
        elif remaining is not None:
            out.append(remaining)
    return out


class Pointers(AgentMiddleware[AgentState[None], None, None]):
    """Stamp every result and reply; before each model call hide the folded, say the fill."""

    def __init__(self, window: int) -> None:
        super().__init__()
        self.window = window

    async def awrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Callable[[ToolCallRequest], Awaitable[ToolMessage | Command[object]]],
    ) -> ToolMessage | Command[object]:
        moved = begun(request.state["messages"])
        if moved:
            text = f"the work moved to {moved[0][0]['chat']}; say so and stop"
            body = json.dumps({"refusal": Refusal.NOT_LIVE, "message": text})
            call = request.tool_call
            return stamped(ToolMessage(body, tool_call_id=str(call["id"]), name=call["name"]))
        return stamped(await handler(request))

    async def awrap_model_call(
        self,
        request: ModelRequest[None],
        handler: Callable[[ModelRequest[None]], Awaitable[ModelResponse[None]]],
    ) -> ModelResponse[None]:
        made = folds(request.messages)
        gone = fold.hidden([name for name, _ in results(request.messages)], made)
        messages = shown(request.messages, gone)
        count = used(request.messages)
        if count is not None:
            messages = [*messages, HumanMessage(fill(count, self.window))]
        response = await handler(request.override(messages=messages))
        reply = response.result[-1]
        # Shown over the window, the model's one chance was to fold; any other call ends the turn.
        broke = isinstance(reply, AIMessage) and any(
            c["name"] != fold.NAME for c in reply.tool_calls
        )
        if count is not None and count > self.window and broke:
            message = f"{fill(count, self.window)}: over the window and the model did not fold"
            raise Refused(Refusal.TOO_LARGE, message)
        if isinstance(reply, AIMessage):
            response.result[-1] = answered(reply)
        return response
