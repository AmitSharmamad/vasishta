"""The window's tools in LangChain's loop: fold, unfold, read and new, the state injected."""

import json
from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from langchain_core.messages import AIMessage, AnyMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langchain_core.tools import InjectedToolCallId, StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.prebuilt import InjectedState
from langgraph.types import Command
from pydantic import BaseModel, create_model

from vasishta.agent.providers.langchain.owner import owns, user_of
from vasishta.agent.providers.langchain.pointers import (
    folds,
    results,
    stamp,
    table,
    unstamp,
    words,
)
from vasishta.agent.tools.kernel import fold, new, read, unfold
from vasishta.agent.tools.signature import Reason, malformed
from vasishta.config import Config
from vasishta.host import Connections, Host
from vasishta.pointers import bare, pointer, shown
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.event import Event
from vasishta.world.sandbox.files import stage

#: How a continued chat's first line begins; the chat it came from follows, then a full stop.
OPENING = "Continued from "


class Injected(BaseModel):
    """What LangGraph hands a window tool from the chat's state; never in the model's schema."""

    messages: Annotated[list[AnyMessage], InjectedState("messages")]
    tool_call_id: Annotated[str, InjectedToolCallId]


async def saved(saver: BaseCheckpointSaver[str], chat: str, user_id: UUID) -> list[AnyMessage]:
    """A chat's messages off the checkpointer; none for a chat not there, or not this user's."""
    kept = await saver.aget_tuple(RunnableConfig(configurable={"thread_id": chat}))
    if kept is None or not owns(user_id, kept.metadata):
        return []
    return list(kept.checkpoint["channel_values"].get("messages", []))


CARRIED = "Carried from it, readable by pointer:\n"


def opening(chat_id: str, opened: dict[str, object]) -> str:
    """A continued chat's first message: where it came from, the brief, the carried one a line."""
    rows = opened["pointers"] if isinstance(opened["pointers"], list) else []
    lines = "\n".join(f"{row['pointer']} {row['tool']} · {row['reason']}" for row in rows)
    carried = f"\n\n{CARRIED}{lines}" if rows else ""
    return f"{OPENING}{shown('chat', chat_id)}.\n\n{opened['brief']}{carried}"


def opened(text: str) -> tuple[str, str, list[tuple[str, str, str]]] | None:
    """The opening read back from a first message: the chat, the brief, the carried rows."""
    if not text.startswith(OPENING):
        return None
    head, _, rest = text.partition(".\n\n")
    brief, _, carried = rest.partition(f"\n\n{CARRIED}")
    rows = []
    for line in carried.splitlines():
        name, _, after = line.partition(" ")
        tool, _, reason = after.partition(" · ")
        rows.append((bare(name), tool, reason))
    return bare(head[len(OPENING) :]), brief, rows


def just_opened(messages: list[AnyMessage]) -> bool:
    """A continued chat that has not answered yet: still on the message that moved with it."""
    answered = any(isinstance(m, AIMessage) and not m.tool_calls for m in messages)
    return parent(messages) is not None and not answered


def parent(messages: list[AnyMessage]) -> str | None:
    """The chat this one continued from, named on its first line; none for one opened by hand."""
    first = unstamp(words(messages[0].content))[1] if messages else ""
    if not first.startswith(OPENING):
        return None
    return bare(first[len(OPENING) :].partition(".")[0])


async def chain(
    saver: BaseCheckpointSaver[str], messages: list[AnyMessage], user_id: UUID
) -> list[list[AnyMessage]]:
    """The chat's messages, then each of the user's chats it continued from, the oldest last."""
    chats = [messages]
    while (above := parent(chats[-1])) is not None:
        chats.append(await saved(saver, above, user_id))
    return chats


def own(fields: dict[str, object]) -> dict[str, object]:
    """The call's own fields: what is left once the injected and the carried are taken off."""
    carried = {*Injected.model_fields, *Reason.model_fields}
    return {key: value for key, value in fields.items() if key not in carried}


def answer(call_id: str, name: str, text: str) -> Command[object]:
    return Command(update={"messages": [ToolMessage(text, tool_call_id=call_id, name=name)]})


def refused(call_id: str, name: str, error: Refused) -> Command[object]:
    return answer(call_id, name, json.dumps({"refusal": error.refusal, "message": error.message}))


@dataclass(frozen=True)
class FoldTool:
    async def invoke(self, **fields: object) -> Command[object]:
        given, reason = Injected.model_validate(fields), Reason.model_validate(fields).reason
        call = fold.FoldCall.model_validate(own(fields))
        order = [name for name, _ in results(given.messages)]
        for name in (call.first, call.last):
            if name is not None and name not in order:
                missing = Refused(
                    Refusal.MALFORMED_CALL, f"no message or result #{name} in this chat"
                )
                return refused(given.tool_call_id, fold.NAME, missing)
        made = fold.fold(call.first, call.last, reason)
        text = stamp("fold", made.block, made.model_dump_json(exclude={"block"}))
        return answer(given.tool_call_id, fold.NAME, text)


@dataclass(frozen=True)
class UnfoldTool:
    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = unfold.UnfoldCall.model_validate(own(fields))
        order = [name for name, _ in results(given.messages)]
        try:
            unfold.unfold(order, folds(given.messages), call.block)
        except Refused as error:
            return refused(given.tool_call_id, unfold.NAME, error)
        block = shown("fold", call.block)
        return answer(given.tool_call_id, unfold.NAME, json.dumps({"block": block}))


def arrived(config: Config, event: Event) -> str:
    """An event as the model reads it: its type, when it came, its payload; a long one is a file."""
    text = event.model_dump_json(include={"type", "received_at", "payload"})
    if len(text) <= config.response_chars:
        return text
    file = stage(config, text.encode(), "application/json", "event.json")
    return json.dumps({"type": event.type, "file": file.model_dump()})


@dataclass(frozen=True)
class ReadTool:
    host: Host
    connections: Connections
    saver: BaseCheckpointSaver[str]

    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = read.ReadCall.model_validate(own(fields))
        user = user_of()
        if call.pointer is None:
            messages = await saved(self.saver, call.chat, user) if call.chat else given.messages
            return answer(given.tool_call_id, read.NAME, table(messages, folds(messages)))
        for messages in await chain(self.saver, given.messages, user):
            found = dict(results(messages))
            if call.pointer in found:
                text = unstamp(words(found[call.pointer].content))[1]
                return answer(given.tool_call_id, read.NAME, text)
        return await self.outside(given.tool_call_id, user, call.pointer)

    async def outside(self, call_id: str, user_id: UUID, name: str) -> Command[object]:
        """What no chat holds: the user's event of this hash, or the refusal."""
        async with self.connections() as connection:
            event = await Event.mine(connection, user_id, name)
        if event is not None:
            return answer(call_id, read.NAME, arrived(self.host.config, event))
        message = f"no message or result #{name} in this chat or the ones it continued from"
        return refused(call_id, read.NAME, Refused(Refusal.MALFORMED_CALL, message))


@dataclass(frozen=True)
class NewTool:
    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = new.NewCall.model_validate(own(fields))
        if just_opened(given.messages):
            error = Refused(Refusal.NOT_LIVE, "this chat was just opened for this; go on here")
            return refused(given.tool_call_id, new.NAME, error)
        rows = {
            bare(row["pointer"]): row
            for row in json.loads(table(given.messages, folds(given.messages)))
        }
        missing = [name for name in call.pointers if name not in rows]
        if missing:
            text = f"no result #{missing[0]} in this chat"
            return refused(given.tool_call_id, new.NAME, Refused(Refusal.MALFORMED_CALL, text))
        opened = {
            "chat": shown("chat", pointer()),
            "brief": call.brief,
            "pointers": [rows[name] for name in call.pointers],
        }
        return answer(given.tool_call_id, new.NAME, json.dumps(opened))


def tools(
    host: Host, connections: Connections, saver: BaseCheckpointSaver[str]
) -> list[StructuredTool]:
    """The four window tools, their schema the call with reason first and the state injected."""
    bound = (
        (fold, fold.FoldCall, FoldTool().invoke),
        (unfold, unfold.UnfoldCall, UnfoldTool().invoke),
        (read, read.ReadCall, ReadTool(host, connections, saver).invoke),
        (new, new.NewCall, NewTool().invoke),
    )
    return [
        StructuredTool.from_function(
            coroutine=invoke,
            name=module.NAME,
            description=module.DESCRIPTION,
            args_schema=create_model(call.__name__, __base__=(call, Reason, Injected)),
            handle_validation_error=malformed,
        )
        for module, call, invoke in bound
    ]
