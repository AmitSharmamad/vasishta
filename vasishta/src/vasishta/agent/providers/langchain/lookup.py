"""The lookup in LangChain's loop: memories gated before each model call, the log after it."""

import json
from collections.abc import Awaitable, Callable
from operator import itemgetter
from uuid import UUID

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall
from langgraph.config import get_stream_writer

from vasishta.agent.providers.langchain.owner import chat_of, user_of
from vasishta.agent.providers.langchain.pointers import (
    EVENT,
    calls,
    results,
    unstamp,
    whole,
    words,
)
from vasishta.agent.tools.kernel import recall, remember, revise
from vasishta.host import Connections, Host
from vasishta.kernel.injection.judge import CUT, STEERS, Judgment, Situation, Word, judged
from vasishta.kernel.memory.log import Log, block, observation
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import bare, short
from vasishta.world.core.refusals import Refused

#: Of each kind, the nearest offered to the judge; `injected` is the block when nothing judges.
CANDIDATES = 10
#: The tools whose answers put memory ids in front of the model.
HOLDING = (recall.NAME, remember.NAME, revise.NAME)
#: One observation: where it sits, what it is looked up with, its text cut short, its reason.
Observed = tuple[int, str, str, str]
#: What was found for one observation: where it sits, and the memories.
Found = tuple[int, list[Memory]]


def turn_of(messages: list[AnyMessage]) -> tuple[str, str]:
    """The pointer and the words of the user message that opened this turn."""
    for message in reversed(messages):
        if isinstance(message, HumanMessage):
            name, text = unstamp(words(message.content))
            return name or "", text
    return "", ""


def model_of(messages: list[AnyMessage]) -> str | None:
    """The model that wrote the latest reply, as its provider names it; none before the first."""
    for message in reversed(messages):
        if isinstance(message, AIMessage):
            name = message.response_metadata.get("model_name")
            return name if isinstance(name, str) else None
    return None


def observations(messages: list[AnyMessage]) -> list[Observed]:
    """What arrived since the model last spoke: the message, or each result keyed by its reason."""
    by_id = calls(messages)
    found: list[Observed] = []
    for index in range(len(messages) - 1, -1, -1):
        message = messages[index]
        if isinstance(message, AIMessage):
            break
        if isinstance(message, HumanMessage):
            text = unstamp(words(message.content))[1][:CUT]
            found.append((index, text, text, ""))
            break
        if isinstance(message, ToolMessage):
            # A call refused as malformed may carry no reason; its refusal is still observed.
            # An event answers no call, so it has none either.
            reason = (
                ""
                if message.name == EVENT
                else str(by_id[message.tool_call_id]["args"].get("reason", ""))
            )
            text = unstamp(words(message.content))[1]
            found.append((index, observation(reason, text), text[:CUT], reason))
    return found[::-1]


def cited(call: ToolCall) -> list[object]:
    """A call's citations as the model wrote them; none when a malformed call gave no list."""
    given = call["args"].get("citations", [])
    return given if isinstance(given, list) else []


def named(message: AIMessage) -> list[str]:
    """The hashes the model's calls cited; those that are memories are the ones it relied on."""
    return sorted({bare(str(prefix)) for call in message.tool_calls for prefix in cited(call)})


def holding(messages: list[AnyMessage]) -> list[str]:
    """Memory ids the model can read in unfolded answers of recall, remember and revise."""
    view = whole(messages)
    found: set[str] = set()
    for name, message in results(messages):
        if view.get(name) not in HOLDING:
            continue
        try:
            body = json.loads(unstamp(words(message.content))[1])
        except ValueError:
            continue
        rows = body if isinstance(body, list) else [body]
        found.update(bare(str(row["id"])) for row in rows if isinstance(row, dict) and "id" in row)
    return sorted(found)


def weighed(memory: Memory, judgment: Judgment, word: Word, *, injected: bool) -> dict[str, object]:
    """One candidate as the chat hears of it: its standing, the judge's number, in or out."""
    last_used = None if memory.last_used_at is None else memory.last_used_at.date().isoformat()
    return {
        "id": short(memory.id),
        "kind": memory.kind,
        "body": memory.body,
        "nearness": memory.similarity,
        "shown": memory.shown,
        "named": memory.used,
        "last_used": last_used,
        "revised": memory.updated_at.date().isoformat(),
        "answer": word,
        "strength": judgment.strength,
        "injected": injected,
    }


def chosen(
    found: list[Found], verdicts: dict[UUID, Judgment], injected: int
) -> tuple[list[Found], dict[UUID, Word]]:
    """What steers per observation and the word the log keeps; nothing judged, today's block."""
    if all(one.strength is None for one in verdicts.values()):
        unjudged: dict[UUID, Word] = {m.id: "unjudged" for _, rows in found for m in rows}
        return [(index, rows[:injected]) for index, rows in found], unjudged
    words: dict[UUID, Word] = {
        m.id: "steers" if (verdicts[m.id].strength or 0.0) >= STEERS else "held"
        for _, rows in found
        for m in rows
    }
    return [(index, [m for m in rows if words[m.id] == "steers"]) for index, rows in found], words


def after(messages: list[AnyMessage], index: int) -> int:
    """Where a block for the message at index goes: past the last result of the reply it answers.

    A reply's results follow it unbroken, whatever the model, so the block waits for the last.
    """
    end = index
    while (
        isinstance(messages[end], ToolMessage)
        and end + 1 < len(messages)
        and isinstance(messages[end + 1], ToolMessage)
    ):
        end += 1
    return end + 1


def placed(
    messages: list[AnyMessage], found: list[Found], present: list[Memory]
) -> list[AnyMessage]:
    """Each block past the reply's results it answers; the turn's earlier lines after its ask."""
    shown = list(messages)
    opened = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=-1)
    blocks = [(opened, present), *found] if present and opened >= 0 else list(found)
    for index, rows in sorted(blocks, key=itemgetter(0), reverse=True):
        text = block(rows)
        if text:
            shown.insert(after(messages, index), HumanMessage(text))
    return shown


class Lookup(AgentMiddleware[AgentState[None], None, None]):
    """Before the model: the memories judged to steer; after it: what was shown and named."""

    def __init__(self, host: Host, connections: Connections) -> None:
        super().__init__()
        self.host = host
        self.connections = connections

    async def gate(
        self, messages: list[AnyMessage], chat_id: str
    ) -> tuple[list[Found], dict[UUID, Judgment], list[Memory], set[UUID]]:
        """Candidates per observation less the present, judged; in view; the rule first shown."""
        seen = observations(messages)
        turn, task = turn_of(messages)
        if not seen:
            return [], {}, [], set()
        try:
            vectors = await self.host.embed([key for _, key, _, _ in seen])
        except Refused:  # the embedder not answering: the call goes on with no memories
            return [], {}, [], set()
        user = user_of()
        async with self.connections() as connection:
            present = await Log.present(connection, chat_id, turn)
            rule = await Memory.rule(connection, user)
            pinned = {rule.id} if rule is not None and rule.id not in present else set()
            held = await Memory.by_prefixes(connection, user, holding(messages))
            skip = sorted(present | pinned | {m.id for m in held})
            found = [
                (index, await Memory.nearest(connection, user, v, CANDIDATES, skip=skip))
                for (index, _, _, _), v in zip(seen, vectors, strict=True)
            ]
            in_view = await Memory.among(connection, user, sorted(present | pinned))
        once = {m.id: m for _, rows in found for m in rows}
        situation = Situation(
            task=task,
            observed=[(text, reason) for _, _, text, reason in seen],
            present=[(short(m.id), m.body) for m in in_view + held],
        )
        answers = await judged(self.host.config.judge, situation, list(once.values()))
        verdicts = {m.id: answers[short(m.id)] for m in once.values()}
        return found, verdicts, in_view, pinned

    def tell(
        self,
        found: list[Found],
        verdicts: dict[UUID, Judgment],
        words: dict[UUID, Word],
        shown: set[UUID],
    ) -> None:
        """The chat hears what the gate did: every candidate once, the injected ones first."""
        once = {m.id: m for _, rows in found for m in rows}
        rows = [
            weighed(m, verdicts[m.id], words[m.id], injected=m.id in shown) for m in once.values()
        ]
        rows.sort(key=lambda row: not row["injected"])
        get_stream_writer()({"kind": "shown_memories", "memories": rows})

    async def log(
        self,
        reply: AIMessage,
        turn: str,
        shown: set[UUID],
        verdicts: dict[UUID, Judgment],
        words: dict[UUID, Word],
    ) -> None:
        chat_id = chat_of()
        async with self.connections() as connection:
            relied = await Memory.by_prefixes(connection, user_of(), named(reply))
            used = {m.id for m in relied}
            await Log.write(connection, chat_id, turn, str(reply.id), shown, used, verdicts, words)

    async def awrap_model_call(
        self,
        request: ModelRequest[None],
        handler: Callable[[ModelRequest[None]], Awaitable[ModelResponse[None]]],
    ) -> ModelResponse[None]:
        chat_id = chat_of()
        gated = await self.gate(request.messages, chat_id) if self.host.config.inject else None
        found, verdicts, present, pinned = gated if gated is not None else ([], {}, [], set())
        kept, words = chosen(found, verdicts, self.host.config.injected)
        shown = {memory.id for _, rows in kept for memory in rows} | pinned
        if verdicts:
            self.tell(found, verdicts, words, shown)
        messages = placed(request.messages, kept, present)
        response = await handler(request.override(messages=messages))
        reply = response.result[-1]
        if (
            isinstance(reply, AIMessage)
            and reply.id is not None
            and (shown or verdicts or named(reply))
        ):
            await self.log(reply, turn_of(request.messages)[0], shown, verdicts, words)
        return response
