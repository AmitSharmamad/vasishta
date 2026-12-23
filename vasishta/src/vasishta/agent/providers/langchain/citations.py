"""The one crossing for what a call cites: resolved, checked by shape, judged, and logged after."""

from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from uuid import UUID

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ToolCallRequest
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.types import Command, interrupt
from psycopg import AsyncConnection
from psycopg.rows import DictRow
from pydantic import ValidationError

from vasishta.agent.providers.langchain.owner import chat_of, user_of
from vasishta.agent.providers.langchain.pointers import (
    results,
    unstamp,
    unstamped,
    whole,
    words,
)
from vasishta.agent.providers.langchain.tools import ANSWERED
from vasishta.agent.providers.langchain.window import so_far
from vasishta.agent.tools.signature import SIGNATURES, Asked, Signature
from vasishta.agent.tools.world.search import NAME as SEARCH
from vasishta.host import Connections, Host
from vasishta.kernel.citation import check, judge
from vasishta.kernel.citation.check import Cited, Document
from vasishta.kernel.citation.impressions import Impression, Shown
from vasishta.kernel.citation.log import Click, held_up
from vasishta.kernel.injection.judge import CUT
from vasishta.kernel.memory.log import Log
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import bare, short
from vasishta.world.core.refusals import Refusal, Refused, envelope

BY_NAME: dict[str, Signature] = {one.name: one for one in SIGNATURES}
#: What the crossing keeps from before the call for after it: the documents, the judgment.
Checked = tuple[list[Document], judge.Judgment | None]
#: What stays on the result for the chat to read: how the call went, not what a search showed.
KEPT = ("outcome", "status")


@dataclass(frozen=True)
class Crossing:
    """One call as it crossed: whose and where it ran, which call and reply it was, how it went."""

    user_id: UUID
    chat_id: str
    call_id: str
    reply: str
    tool: str
    went: dict[str, object]


def split(signature: Signature | None, args: dict[str, object]) -> Asked | None:
    """The call as its signature reads it; none for a window tool or a call that does not fit."""
    if signature is None:
        return None
    try:
        return signature.split(args)
    except ValidationError:
        return None


def reply_of(messages: list[AnyMessage], call_id: str) -> str:
    """The model message that made this call, by its id."""
    for message in messages:
        if isinstance(message, AIMessage) and any(c["id"] == call_id for c in message.tool_calls):
            return str(message.id)
    return ""


def refusal(call: ToolCall, refused: Refused, judged: judge.Judgment | None) -> ToolMessage:
    """The refusal as the call's answer, with the judge's word on it when it was judged."""
    return ToolMessage(
        envelope(refused),
        tool_call_id=str(call["id"]),
        name=str(call["name"]),
        artifact=None if judged is None else {"judgment": judged.model_dump()},
    )


def allowed(signature: Signature, asked: Asked, judged: judge.Judgment | None) -> None:
    """A world change the judge is against is refused."""
    traits = signature.traits
    changes = traits is not None and not traits.reads(asked.call)
    why = judge.denied(judged) if changes and judged is not None else None
    if why is not None:
        raise Refused(Refusal.MALFORMED_CALL, why)


def held(call: ToolCall, cited: list[Cited]) -> dict[str, object]:
    """LangChain's own pause shape, its description the summary of each document that asks first."""
    asking = [one.document for one in cited if one.document is not None and one.document.hitl]
    description = "\n".join(check.summary(document) for document in asking)
    request = {"name": call["name"], "args": call["args"], "description": description}
    return {"action_requests": [request]}


def approved(decided: object) -> bool:
    """The resume as the chat sends it: one decision per held call, every one an approve."""
    decisions = decided.get("decisions") if isinstance(decided, dict) else None
    return isinstance(decisions, list) and all(
        isinstance(one, dict) and one.get("type") == "approve" for one in decisions
    )


def confirmed(
    signature: Signature, call: ToolCall, cited: list[Cited], documents: list[Document]
) -> None:
    """A call resting on a flagged document waits on the user, unless its tool asked by trait."""
    traits = signature.traits
    asks = traits is not None and traits.confirms is None and any(one.hitl for one in documents)
    if asks and not approved(interrupt(held(call, cited))):
        raise Refused(Refusal.NOT_ALLOWED, "the user declined this call")


def ran(went: Mapping[str, object]) -> bool:
    """Whether the call reached the world: it answered with a status, or answered without one."""
    return isinstance(went.get("status"), int) or went.get("outcome") == ANSWERED


def places(went: Mapping[str, object]) -> Shown:
    """What a search showed, as the log takes it; nothing when the call showed nothing."""
    listed = went.get("shown")
    if not isinstance(listed, list):
        return []
    return [(str(s), str(k), int(p), float(score)) for s, k, p, score in listed]


def in_window(pointers: list[str], messages: list[AnyMessage]) -> tuple[list[Cited], list[str]]:
    """Each pointer as the message of this window it names, and those naming none."""
    shown = dict(results(messages))
    in_view = whole(messages)
    found: list[Cited] = []
    elsewhere: list[str] = []
    for pointer in pointers:
        name = bare(pointer)
        message = shown.get(name)
        if isinstance(message, HumanMessage):
            text = unstamp(words(message.content))[1]
            found.append(Cited(pointer=pointer, role="ask", text=text))
        elif isinstance(message, AIMessage):
            text = unstamped(words(message.content))
            found.append(Cited(pointer=pointer, role="answer", text=text))
        elif isinstance(message, ToolMessage) and name in in_view:
            text = unstamp(words(message.content))[1][:CUT]
            found.append(Cited(pointer=pointer, role="result", text=text))
        else:
            elsewhere.append(pointer)
    return found, elsewhere


class Citations(AgentMiddleware[AgentState[None], None, None]):
    """Before a world call: what it cites, resolved and judged; after: the logs, and the card."""

    def __init__(
        self, host: Host, connections: Connections, saver: BaseCheckpointSaver[str]
    ) -> None:
        super().__init__()
        self.host = host
        self.connections = connections
        self.saver = saver

    async def resolved(self, pointers: list[str], messages: list[AnyMessage]) -> list[Cited]:
        """Each pointer as what it names: a message in view, a memory, a document; else refused."""
        found, elsewhere = in_window(pointers, messages)
        prefixes = [bare(p) for p in elsewhere]
        async with self.connections() as connection:
            held = await Memory.by_prefixes(connection, user_of(), prefixes)
            read = await check.documents(connection, prefixes)
        bodies = {short(m.id): m.body for m in held}
        docs = {short(d.id): d for d in read}
        for pointer in elsewhere:
            body = bodies.get(bare(pointer))
            doc = docs.get(bare(pointer))
            if body is not None:
                found.append(Cited(pointer=pointer, role="memory", text=body))
            elif doc is not None:
                text = doc.content[:CUT]
                found.append(Cited(pointer=pointer, role="documentation", text=text, document=doc))
            else:
                message = f"{pointer} names nothing: not in view, not a memory, not a document"
                raise Refused(Refusal.MALFORMED_CALL, message)
        return found

    async def checked(
        self, one: Signature, asked: Asked, cited: list[Cited], messages: list[AnyMessage]
    ) -> Checked:
        """The shape rules, then the judge."""
        traits = one.traits
        if traits is None:
            return [], None
        if traits.cites:
            check.documented(cited)
        if not traits.reads(asked.call):
            check.asked(cited)
        step = judge.Step(
            tool=one.name,
            does=one.description,
            reason=asked.reason,
            call=asked.call.model_dump(mode="json"),
            chain=await so_far(self.saver, messages, user_of()),
        )
        documents = [one.document for one in cited if one.document is not None]
        return documents, await judge.judged(self.host.config.judge, step, documents, cited)

    async def awrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Callable[[ToolCallRequest], Awaitable[ToolMessage | Command[object]]],
    ) -> ToolMessage | Command[object]:
        call = request.tool_call
        signature = BY_NAME.get(str(call["name"]))
        asked = split(signature, dict(call["args"]))
        if signature is None or asked is None:
            return await handler(request)  # a window tool, or a malformed call the tool answers
        messages = request.state["messages"]
        judged: judge.Judgment | None = None
        try:
            cited = await self.resolved(asked.citations, messages)
            documents, judged = await self.checked(signature, asked, cited, messages)
            if self.host.config.hitl:
                allowed(signature, asked, judged)
                confirmed(signature, call, cited, documents)
        except Refused as refused:
            return refusal(call, refused, judged)
        answered = await handler(request)
        if isinstance(answered, ToolMessage):
            went = answered.artifact if isinstance(answered.artifact, dict) else {}
            made = Crossing(
                user_id=user_of(),
                chat_id=chat_of(),
                call_id=str(call["id"]),
                reply=reply_of(messages, str(call["id"])),
                tool=signature.name,
                went=went,
            )
            self.host.later(self.logged(made, cited, documents, judged))
            shown = None if judged is None else judged.model_dump()
            kept = {name: went.get(name) for name in KEPT}
            answered = answered.model_copy(update={"artifact": {**kept, "judgment": shown}})
        return answered

    async def logged(
        self,
        made: Crossing,
        cited: list[Cited],
        documents: list[Document],
        judged: judge.Judgment | None,
    ) -> None:
        """Left for later: a search's showing, a click per document, a memory's outcome and use."""
        named = [bare(c.pointer) for c in cited if c.role == "memory"]
        links = judged.links if judged is not None else []
        unused = [one for one in links if (one.question, one.answer) == ("needed", "fails")]
        unneeded = [bare(one.pointer) for one in unused]
        status = made.went.get("status")
        outcome = str(made.went.get("outcome", ""))
        upheld = held_up(judged, outcome, status if isinstance(status, int) else None)
        async with self.connections() as connection:
            if made.tool == SEARCH:
                await self.shown(connection, made)
            if documents and judged is not None and ran(made.went):
                named_as = [(one.service, one.key) for one in documents]
                seen = await Impression.latest(connection, made.chat_id, named_as)
                cited_as = (documents, judged, status if isinstance(status, int) else None)
                await Click.write(
                    connection, made.user_id, made.chat_id, made.call_id, made.tool, cited_as, seen
                )
            await Log.answered(connection, made.chat_id, named, outcome, held_up=upheld)
            if unneeded:
                await Log.not_needed(connection, made.chat_id, made.reply, unneeded)

    async def shown(self, connection: AsyncConnection[DictRow], made: Crossing) -> None:
        """One impression per hit the search showed, under the search's call; what it asked for."""
        query, side = str(made.went.get("query", "")), str(made.went.get("side", ""))
        await Impression.write(
            connection, made.user_id, made.chat_id, made.call_id, query, side, places(made.went)
        )
        vector = made.went.get("vector")
        if isinstance(vector, list):
            model = self.host.config.embedder.model
            await Impression.asked(
                connection, made.user_id, made.chat_id, made.call_id, model, vector
            )
