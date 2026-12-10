"""The chat tools in LangChain's loop: new, fork, join, stop, tell and ps, the state injected."""

import asyncio
import json
from dataclasses import dataclass

from langchain_core.messages import AIMessage, AnyMessage, ToolMessage
from langchain_core.tools import StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.types import Command
from pydantic import create_model
from pydantic_core import to_json

from vasishta.agent.providers.langchain.lookup import turn_of
from vasishta.agent.providers.langchain.owner import Arrivals, chat_of, lent, user_of
from vasishta.agent.providers.langchain.pointers import (
    calls,
    folds,
    heard,
    marked,
    table,
    unstamp,
    words,
)
from vasishta.agent.providers.langchain.window import (
    FORKED,
    OPENING,
    Injected,
    answer,
    own,
    parent,
    refused,
    saved,
)
from vasishta.agent.tools.kernel import fork, join, new, ps, stop, tell
from vasishta.agent.tools.signature import Reason, malformed
from vasishta.kernel.process import tree
from vasishta.kernel.process.call import Joined, Process, Stopped, Told
from vasishta.pointers import bare, named, pointer, shown
from vasishta.world.core.refusals import Refusal, Refused

CARRIED = "Carried from it, readable by pointer:\n"


def listed(rows: list[dict[str, object]]) -> str:
    """The results carried under a first message, one a line; nothing when none is."""
    lines = "\n".join(f"{row['pointer']} {row['tool']} · {row['reason']}" for row in rows)
    return f"\n\n{CARRIED}{lines}" if rows else ""


def opening(chat_id: str, opened: dict[str, object]) -> str:
    """A continued chat's first message: where it came from, the brief, the carried one a line."""
    rows = opened["pointers"] if isinstance(opened["pointers"], list) else []
    return f"{OPENING}{shown('chat', chat_id)}.\n\n{opened['brief']}{listed(rows)}"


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


def carried(messages: list[AnyMessage], pointers: list[str]) -> list[dict[str, object]]:
    """The table's row of each result named, in order; one not in this chat refuses."""
    rows = {bare(row["pointer"]): row for row in json.loads(table(messages, folds(messages)))}
    missing = [name for name in pointers if name not in rows]
    if missing:
        raise Refused(Refusal.MALFORMED_CALL, f"no result #{missing[0]} in this chat")
    return [rows[name] for name in pointers]


def forked(chat_id: str, at: str, task: str, rows: list[dict[str, object]]) -> str:
    """A forked chat's first message: its parent and the reply that forked it, then its task."""
    head = f"{FORKED}{shown('chat', chat_id)} at {named('answer', at)}."
    return f"{head}\n\n{task}{listed(rows)}"


def reply_of(messages: list[AnyMessage], call_id: str) -> str:
    """The pointer of the model's reply that made this call."""
    made = next(
        m
        for m in reversed(messages)
        if isinstance(m, AIMessage) and any(c["id"] == call_id for c in m.tool_calls)
    )
    name = unstamp(words(made.content))[0]
    assert name is not None  # the window stamps every reply before its calls run
    return name


def arrivals() -> Arrivals:
    """What the running turn lends; a run without refuses, since no chat can be run from it."""
    turn = lent()
    if turn is None:
        raise Refused(Refusal.NOT_LIVE, "no other chat can be run from this one")
    return turn


async def joined(turn: Arrivals, chat_id: str) -> Joined:
    standing, said = await turn.state(chat_id)
    return Joined(chat=shown("chat", chat_id), state=standing, answer=said)


async def waited(turn: Arrivals, chats: list[str], *, first: bool, most: int | None) -> None:
    """Back once the chats end, or the first of them, or this chat is told, or time runs out."""
    ends = [asyncio.ensure_future(turn.ended(one)) for one in chats]
    told = asyncio.ensure_future(turn.heard())
    group = ends if first else [asyncio.gather(*ends)]
    try:
        await asyncio.wait([*group, told], timeout=most, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for task in [*group, *ends, told]:
            task.cancel()


async def later(turn: Arrivals, chat_id: str, call_id: str) -> ToolMessage:
    """A fork not waited on: its answer, once its chat ends, as a second result of the call."""
    await turn.ended(chat_id)
    text = (await joined(turn, chat_id)).model_dump_json()
    return marked(ToolMessage(text, tool_call_id=call_id, name=fork.NAME))


async def mine(saver: BaseCheckpointSaver[str], chats: list[str]) -> None:
    """Every chat named is one of the user's, or the call refuses."""
    for chat_id in chats:
        if not await saved(saver, chat_id, user_of()):
            raise Refused(Refusal.MALFORMED_CALL, f"no chat {shown('chat', chat_id)} of yours")


def going(messages: list[AnyMessage]) -> list[str]:
    """The calls still running in a chat, each as its tool and its reason."""
    answered = {m.tool_call_id for m in messages if isinstance(m, ToolMessage)}
    return [
        f"{call['name']}: {call['args'].get('reason', '')}"
        for call in calls(messages).values()
        if call["id"] not in answered
    ]


@dataclass(frozen=True)
class NewTool:
    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = new.NewCall.model_validate(own(fields))
        if just_opened(given.messages):
            error = Refused(Refusal.NOT_LIVE, "this chat was just opened for this; go on here")
            return refused(given.tool_call_id, new.NAME, error)
        try:
            rows = carried(given.messages, call.pointers)
        except Refused as error:
            return refused(given.tool_call_id, new.NAME, error)
        opened = {"chat": shown("chat", pointer()), "brief": call.brief, "pointers": rows}
        return answer(given.tool_call_id, new.NAME, json.dumps(opened))


@dataclass(frozen=True)
class ForkTool:
    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = fork.ForkCall.model_validate(own(fields))
        here = chat_of()
        try:
            turn = arrivals()
            tree.fork(turn.children, turn.running, here)
            rows = carried(given.messages, call.pointers)
        except Refused as error:
            return refused(given.tool_call_id, fork.NAME, error)
        chat_id = pointer()
        at = reply_of(given.messages, given.tool_call_id)
        turn.open(chat_id, heard(forked(here, at, call.task, rows)))
        if call.wait:
            await waited(turn, [chat_id], first=True, most=None)
        now = await joined(turn, chat_id)
        # Not waited on, or the wait cut short by a tell: its answer follows on its own.
        if now.state in ("running", "waiting on the user"):
            turn.apart(later(turn, chat_id, given.tool_call_id))
        return answer(given.tool_call_id, fork.NAME, now.model_dump_json())


@dataclass(frozen=True)
class JoinTool:
    saver: BaseCheckpointSaver[str]

    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = join.JoinCall.model_validate(own(fields))
        try:
            turn = arrivals()
            tree.join(turn.children, chat_of(), call.chats)
            await mine(self.saver, call.chats)
        except Refused as error:
            return refused(given.tool_call_id, join.NAME, error)
        await waited(turn, call.chats, first=call.first, most=call.timeout)
        rows = [await joined(turn, one) for one in call.chats]
        return answer(given.tool_call_id, join.NAME, to_json(rows).decode())


@dataclass(frozen=True)
class StopTool:
    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = stop.StopCall.model_validate(own(fields))
        try:
            turn = arrivals()
            tree.stop(turn.children, chat_of(), call.chats)
        except Refused as error:
            return refused(given.tool_call_id, stop.NAME, error)
        for one in call.chats:
            turn.stop(one)
        done = Stopped(chats=[shown("chat", one) for one in call.chats])
        return answer(given.tool_call_id, stop.NAME, done.model_dump_json())


@dataclass(frozen=True)
class TellTool:
    saver: BaseCheckpointSaver[str]

    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = tell.TellCall.model_validate(own(fields))
        try:
            turn = arrivals()
            await mine(self.saver, [call.chat])
        except Refused as error:
            return refused(given.tool_call_id, tell.NAME, error)
        said = f"From {shown('chat', chat_of())}, another of your chats:\n{call.text}"
        await turn.tell(call.chat, heard(said))
        done = Told(chat=shown("chat", call.chat))
        return answer(given.tool_call_id, tell.NAME, done.model_dump_json())


@dataclass(frozen=True)
class PsTool:
    saver: BaseCheckpointSaver[str]

    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        try:
            turn = arrivals()
        except Refused as error:
            return refused(given.tool_call_id, ps.NAME, error)
        here, rows = chat_of(), []
        for chat_id in list(turn.running):
            messages = await saved(self.saver, chat_id, user_of())
            if not messages:
                continue  # another user's chat
            parents = tree.above(turn.children, chat_id)
            row = Process(
                chat=shown("chat", chat_id),
                here=chat_id == here,
                parent=shown("chat", parents[0]) if parents else None,
                children=[shown("chat", one) for one in turn.children.get(chat_id, [])],
                asked=turn_of(messages)[1],
                calls=going(messages),
            )
            rows.append(row)
        return answer(given.tool_call_id, ps.NAME, to_json(rows).decode())


def tools(saver: BaseCheckpointSaver[str]) -> list[StructuredTool]:
    """The six chat tools, their schema the call with reason first and the state injected."""
    bound = (
        (new, new.NewCall, NewTool().invoke),
        (fork, fork.ForkCall, ForkTool().invoke),
        (join, join.JoinCall, JoinTool(saver).invoke),
        (stop, stop.StopCall, StopTool().invoke),
        (tell, tell.TellCall, TellTool(saver).invoke),
        (ps, ps.PsCall, PsTool(saver).invoke),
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
