"""The one crossing for what a call cites: resolved, checked by shape, judged, and logged after."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ToolCallRequest
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall
from langgraph.types import Command
from pydantic import ValidationError

from vasishta.agent.providers.langchain.owner import chat_of, user_of
from vasishta.agent.providers.langchain.pointers import (
    results,
    unstamp,
    unstamped,
    whole,
    words,
)
from vasishta.agent.tools.signature import SIGNATURES, Asked, Signature
from vasishta.host import Connections, Host
from vasishta.kernel.citation import check, judge
from vasishta.kernel.citation.check import Cited, Document
from vasishta.kernel.citation.log import Click, held_up
from vasishta.kernel.injection.judge import CUT
from vasishta.kernel.memory.log import Log
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import bare, short
from vasishta.world.core.refusals import Refusal, Refused, envelope

BY_NAME: dict[str, Signature] = {one.name: one for one in SIGNATURES}
#: What the crossing keeps from before the call for after it: the documents, the judgment.
Checked = tuple[list[Document], judge.Judgment | None]


@dataclass(frozen=True)
class Crossing:
    """One call as it crossed: where it ran, which call and reply it was, and how it went."""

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


def refusal(call: ToolCall, refused: Refused) -> ToolMessage:
    return ToolMessage(envelope(refused), tool_call_id=str(call["id"]), name=str(call["name"]))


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

    def __init__(self, host: Host, connections: Connections) -> None:
        super().__init__()
        self.host = host
        self.connections = connections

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
                found.append(
                    Cited(
                        pointer=pointer,
                        role="documentation",
                        text=text,
                        service=doc.service,
                        document=doc,
                    )
                )
            else:
                message = f"{pointer} names nothing: not in view, not a memory, not a document"
                raise Refused(Refusal.MALFORMED_CALL, message)
        return found

    async def checked(self, one: Signature, asked: Asked, cited: list[Cited]) -> Checked:
        """The shape rules, then the judge; a world change whose asks all fail is refused."""
        traits = one.traits
        if traits is None:
            return [], None
        if traits.cites:
            check.documented(cited, asked.call)
        changes = not traits.reads(asked.call)
        if changes:
            check.asked(cited)
        if not cited:
            return [], None
        documents = [one.document for one in cited if one.document is not None]
        pinned = self.host.config.judge
        judged = await judge.judged(pinned, asked.reason, asked.call, documents, cited)
        why = judge.denied(judged) if changes else None
        if why is not None:
            raise Refused(Refusal.MALFORMED_CALL, why)
        return documents, judged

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
        try:
            cited = await self.resolved(asked.citations, messages)
            documents, judged = await self.checked(signature, asked, cited)
        except Refused as refused:
            return refusal(call, refused)
        answered = await handler(request)
        if isinstance(answered, ToolMessage):
            made = Crossing(
                chat_id=chat_of(),
                call_id=str(call["id"]),
                reply=reply_of(messages, str(call["id"])),
                tool=signature.name,
                went=answered.artifact if isinstance(answered.artifact, dict) else {},
            )
            self.host.later(self.logged(made, cited, documents, judged))
            shown = None if judged is None else judged.model_dump()
            answered = answered.model_copy(update={"artifact": {**made.went, "judgment": shown}})
        return answered

    async def logged(
        self,
        made: Crossing,
        cited: list[Cited],
        documents: list[Document],
        judged: judge.Judgment | None,
    ) -> None:
        """What is left for later: a click per document, the outcome and the use on each memory."""
        named = [bare(c.pointer) for c in cited if c.role == "memory"]
        links = judged.links if judged is not None else []
        unused = [one for one in links if (one.question, one.answer) == ("needed", "fails")]
        unneeded = [bare(one.pointer) for one in unused]
        status = made.went.get("status")
        outcome = str(made.went.get("outcome", ""))
        upheld = held_up(judged, outcome, status if isinstance(status, int) else None)
        async with self.connections() as connection:
            if documents and judged is not None and isinstance(status, int):  # it ran
                cited_as = (documents, judged, status)
                await Click.write(connection, made.chat_id, made.call_id, made.tool, cited_as)
            await Log.answered(connection, made.chat_id, named, outcome, held_up=upheld)
            if unneeded:
                await Log.not_needed(connection, made.chat_id, made.reply, unneeded)
