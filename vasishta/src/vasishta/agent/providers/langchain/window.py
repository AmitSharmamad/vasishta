"""The window's tools in LangChain's loop: fold, unfold and read, the state injected."""

import json
from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from langchain_core.messages import AIMessage, AnyMessage, ToolMessage
from langchain_core.messages.tool import ToolCall
from langchain_core.runnables import RunnableConfig
from langchain_core.tools import InjectedToolCallId, StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.prebuilt import InjectedState
from langgraph.types import Command
from pydantic import BaseModel, JsonValue, create_model

from vasishta.agent.providers.langchain.owner import owns, user_of
from vasishta.agent.providers.langchain.pointers import (
    EVENT,
    about,
    calls,
    folds,
    kind_of,
    results,
    stamp,
    table,
    unstamp,
    words,
)
from vasishta.agent.tools.kernel import fold, read, unfold
from vasishta.agent.tools.signature import Reason, malformed
from vasishta.kernel.injection.judge import CUT
from vasishta.pointers import bare, shown
from vasishta.world.core.refusals import Refusal, Refused

#: How a continued chat's first line begins; the chat it came from follows, then a full stop.
OPENING = "Continued from "
#: How a forked chat's first line begins; its parent follows, then where it forked, a full stop.
FORKED = "Forked from "
#: What the judge reads someone's words under, by the kind their pointer names.
SAID = {"user": "user_said", "answer": "agent_answered"}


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


def parent(messages: list[AnyMessage]) -> str | None:
    """The chat this one continued or was forked from, named on its first line.

    None for one opened by hand.
    """
    first = unstamp(words(messages[0].content))[1] if messages else ""
    head = next((one for one in (OPENING, FORKED) if first.startswith(one)), None)
    if head is None:
        return None
    return bare(first[len(head) :].partition(".")[0].partition(" ")[0])


async def chain(
    saver: BaseCheckpointSaver[str], messages: list[AnyMessage], user_id: UUID
) -> list[list[AnyMessage]]:
    """The chat's messages, then each of the user's chats it continued from, the oldest last."""
    chats = [messages]
    while (above := parent(chats[-1])) is not None:
        chats.append(await saved(saver, above, user_id))
    return chats


def happened(message: AnyMessage, by_id: dict[str, ToolCall]) -> dict[str, JsonValue]:
    """One message as the judge reads it: who said what, or a step's reason and what came back."""
    kind, text = kind_of(message), unstamp(words(message.content))[1]
    if kind in SAID:
        return {SAID[kind]: text}
    if kind == EVENT:
        return {"event": text[:CUT]}
    return {"step": about(message, by_id)[1], "came_back": text[:CUT]}


async def so_far(
    saver: BaseCheckpointSaver[str], messages: list[AnyMessage], user_id: UUID
) -> list[JsonValue]:
    """All that happened up to now, the oldest chat first, without the words before a call."""
    rows: list[JsonValue] = []
    for chat in reversed(await chain(saver, messages, user_id)):
        by_id = calls(chat)
        for _, message in results(chat):
            if not (isinstance(message, AIMessage) and message.tool_calls):
                rows.append(happened(message, by_id))
    return rows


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


@dataclass(frozen=True)
class ReadTool:
    saver: BaseCheckpointSaver[str]

    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = read.ReadCall.model_validate(own(fields))
        user = user_of()
        messages = await saved(self.saver, call.chat, user) if call.chat else given.messages
        if call.pointer is None:
            return answer(given.tool_call_id, read.NAME, table(messages, folds(messages)))
        for one in await chain(self.saver, messages, user):
            found = dict(results(one))
            if call.pointer in found:
                text = unstamp(words(found[call.pointer].content))[1]
                return answer(given.tool_call_id, read.NAME, text)
        message = (
            f"no message or result #{call.pointer} in the chat or the ones it continued from; "
            "to read another chat's, give its chat with the pointer"
        )
        return refused(given.tool_call_id, read.NAME, Refused(Refusal.MALFORMED_CALL, message))


def tools(saver: BaseCheckpointSaver[str]) -> list[StructuredTool]:
    """The three window tools, their schema the call with reason first and the state injected."""
    bound = (
        (fold, fold.FoldCall, FoldTool().invoke),
        (unfold, unfold.UnfoldCall, UnfoldTool().invoke),
        (read, read.ReadCall, ReadTool(saver).invoke),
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
