"""The turns that are running: each made apart from its readers, followed or stopped by chat."""

import asyncio
import contextvars
import logging
from collections.abc import AsyncGenerator, AsyncIterator, Callable, Coroutine
from dataclasses import dataclass, field
from functools import partial
from typing import Annotated, Self

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AnyMessage, HumanMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langgraph.types import Command
from pydantic_core import to_json

from vasishta.agent.http.users import Me, who
from vasishta.agent.providers.langchain import ps
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.interrupts import TAKEN
from vasishta.agent.providers.langchain.owner import CHAT, Arrived, config_for, owns
from vasishta.agent.providers.langchain.pointers import words
from vasishta.kernel.process.call import Process
from vasishta.kernel.process.tree import above, below
from vasishta.world.core.refusals import Refusal, Refused

#: What a turn takes in: the user's message or their decision, or nothing when a result wakes it.
Payload = InputAgentState | Command[object]
#: How a chat's turn is begun: what it takes in, to the frames it makes.
Again = Callable[[Payload], AsyncIterator[str]]
#: The longest a reader may wait for a chat's next turn, in seconds: under what a proxy gives.
WAIT_MOST = 25
#: What tells a proxy between the server and the page to pass each event on as it is made,
#: neither compressing the stream nor holding it until it ends.
AS_MADE = {"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"}
LOG = logging.getLogger(__name__)


def messages(payload: Payload) -> list[HumanMessage]:
    """The user's messages a payload carries; a decision or a late result carries none."""
    carried = [] if isinstance(payload, Command) else payload["messages"]
    return [one for one in carried if isinstance(one, HumanMessage)]


async def given[Item](
    early: list[Arrived], stream: AsyncIterator[Item]
) -> AsyncIterator[Item | tuple[str, object]]:
    """A graph's stream with what waited for the turn put first: a graph streams no input.

    So a late result or a waiting message that a turn begins on is said as its first event.
    """
    yield "updates", {TAKEN: {"messages": early}}
    async for item in stream:
        yield item


async def kept(
    events: AsyncIterator[str], frames: list[str], grew: asyncio.Condition, ended: asyncio.Event
) -> None:
    """Each frame kept as it comes and its readers told; the end is told however it came."""
    try:
        async for line in events:
            frames.append(line)
            async with grew:
                grew.notify_all()
    finally:
        ended.set()
        async with grew:
            grew.notify_all()


@dataclass(frozen=True)
class Turn:
    """One running turn: where its chat stood before it, and every frame it has made so far."""

    #: How many messages the chat had saved before this turn.
    before: int
    #: The user's message it was sent with, as saved; none when a decision or an arrival began it.
    said: str | None
    #: What waited for the chat and went in as this turn began.
    early: list[Arrived]
    #: How the chat's next turn is begun, when a late result arrives with none running.
    again: Again
    frames: list[str]
    grew: asyncio.Condition
    ended: asyncio.Event
    #: What makes the frames: it goes on when a reader leaves, and stopping the turn cancels it.
    task: asyncio.Task[None]

    @classmethod
    def run(cls, again: Again, payload: Payload, before: int, early: list[Arrived]) -> Self:
        """The turn begun, apart from any reader; what waited goes in ahead of its own message."""
        own = messages(payload)
        said = words(own[-1].content) if own else None
        if not isinstance(payload, Command):
            payload = InputAgentState(messages=[*early, *payload["messages"]])
        frames: list[str] = []
        grew, ended = asyncio.Condition(), asyncio.Event()
        # A context of its own: begun inside another chat's call (fork), the caller's context would
        # carry that call's callbacks, and this turn's words would stream into that chat too.
        task = asyncio.create_task(
            kept(again(payload), frames, grew, ended), context=contextvars.Context()
        )
        return cls(before, said, early, again, frames, grew, ended, task)

    async def read(self) -> AsyncIterator[str]:
        """Every frame from the first, then each new one as it is made, until the turn ends."""
        at = 0
        while True:
            async with self.grew:
                while at == len(self.frames) and not self.ended.is_set():
                    await self.grew.wait()
            if at == len(self.frames):
                return
            yield self.frames[at]
            at += 1


@dataclass(frozen=True)
class Turns:
    graph: Graph
    #: The turns now running, by chat.
    running: dict[str, Turn] = field(default_factory=dict)
    #: What arrived for a chat and no model call has taken yet: a late result, or a message
    #: sent while its turn ran.
    waiting: dict[str, list[Arrived]] = field(default_factory=dict)
    #: What goes on for a chat apart from its turn, a call not waited on; stopping cancels it.
    calls: dict[str, set[asyncio.Task[None]]] = field(default_factory=dict)
    #: Who waits for a chat's next turn to begin.
    watching: dict[str, list[asyncio.Future[None]]] = field(default_factory=dict)
    #: Each chat that forked, with the chats it forked.
    children: dict[str, list[str]] = field(default_factory=dict)
    #: Who waits, in fork or join, for another chat to tell this one something.
    listening: dict[str, list[asyncio.Future[None]]] = field(default_factory=dict)
    #: Who reads GET /ps, let go as any turn begins or ends.
    readers: list[asyncio.Future[None]] = field(default_factory=list)

    def routes(self) -> APIRouter:
        """The running turns, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/chats/{chat_id}/turn", self.follow, methods=["GET"])
        route("/chats/{chat_id}/stop", self.stop, methods=["POST"])
        route("/ps", self.ps, methods=["GET"])
        return router

    def begin(self, chat_id: str, again: Again, payload: Payload, before: int) -> Turn:
        """A turn begun apart from any response; while one runs, a message waits for it instead."""
        if chat_id in self.running:
            carried = messages(payload)
            if not carried:
                raise Refused(Refusal.NOT_LIVE, "this chat is still working on its last turn")
            self.waiting.setdefault(chat_id, []).extend(carried)
            return self.running[chat_id]
        # What still waits goes in with a message; a decision leaves it for the next model call.
        early = [] if isinstance(payload, Command) else self.waiting.pop(chat_id, [])
        turn = Turn.run(again, payload, before, early)
        self.running[chat_id] = turn
        turn.task.add_done_callback(partial(self.finished, chat_id))
        for seen in self.watching.pop(chat_id, []):
            if not seen.done():
                seen.set_result(None)
        self.moved()
        return turn

    def finished(self, chat_id: str, task: asyncio.Task[None]) -> None:
        """A turn that ended is no longer running; unless stopped, what waits begins the next."""
        turn = self.running.pop(chat_id)
        self.moved()
        if self.waiting.get(chat_id) and not task.cancelled():
            self.aside(chat_id, self.wake(chat_id, turn.again))

    def stream(self, chat_id: str, turn: Turn) -> StreamingResponse:
        return StreamingResponse(
            turn.read(), media_type="text/event-stream", headers={"X-Chat": chat_id, **AS_MADE}
        )

    def aside(self, chat_id: str, work: Coroutine[object, object, None]) -> None:
        """Work for a chat that outlives its turn, kept until it ends."""
        task = asyncio.create_task(work)
        self.calls.setdefault(chat_id, set()).add(task)
        task.add_done_callback(partial(self.over, chat_id))

    def over(self, chat_id: str, task: asyncio.Task[None]) -> None:
        """Let done work go; work that failed says so in the log, since no caller waits on it."""
        self.calls[chat_id].discard(task)
        if not task.cancelled() and task.exception() is not None:
            LOG.error("work left running for a chat failed", exc_info=task.exception())

    def apart(
        self, chat_id: str, again: Again, work: Coroutine[object, object, ToolMessage]
    ) -> None:
        """A call not waited on, run apart from the turn that made it."""
        self.aside(chat_id, self.late(chat_id, again, work))

    async def late(
        self, chat_id: str, again: Again, work: Coroutine[object, object, ToolMessage]
    ) -> None:
        """The call's result, when its run ends, waits for the chat; a chat at rest is woken."""
        result = await work
        self.waiting.setdefault(chat_id, []).append(result)
        await self.wake(chat_id, again)

    async def wake(self, chat_id: str, again: Again) -> None:
        """A turn begun on what waits for the chat, when none runs and it waits on no one."""
        held = await self.graph.aget_state(RunnableConfig(configurable={CHAT: chat_id}))
        idle = chat_id not in self.running and not any(task.interrupts for task in held.tasks)
        if idle and self.waiting.get(chat_id):
            before = len(held.values.get("messages", []))
            self.begin(chat_id, again, InputAgentState(messages=[]), before)

    def taken(self, chat_id: str) -> list[Arrived]:
        """What arrived for the chat, handed to the model call about to be made."""
        return self.waiting.pop(chat_id, [])

    async def began(self, chat_id: str, wait: float) -> None:
        """Wait for the chat's next turn to begin, this many seconds at most."""
        seen: asyncio.Future[None] = asyncio.get_running_loop().create_future()
        self.watching.setdefault(chat_id, []).append(seen)
        try:
            await asyncio.wait_for(seen, wait)
        except TimeoutError:
            self.watching[chat_id].remove(seen)

    async def of(self, chat_id: str, me: Me, wait: float) -> Turn:
        """The chat's running turn, for its own user; another's chat, or none running, refuses."""
        held = await self.graph.aget_state(config_for(chat_id, me.id))
        if not owns(me.id, held.metadata):
            raise Refused(Refusal.MALFORMED_CALL, f"no chat {chat_id}")
        if chat_id not in self.running and wait:
            await self.began(chat_id, wait)
        if chat_id not in self.running:
            raise Refused(Refusal.NOT_LIVE, "no turn of this chat is running")
        return self.running[chat_id]

    async def follow(
        self,
        chat_id: str,
        me: Annotated[Me, Depends(who)],
        wait: Annotated[float, Query(ge=0, le=WAIT_MOST)] = 0,
    ) -> StreamingResponse:
        """GET /chats/{chat_id}/turn?wait=: the running turn's events from its first.

        With `wait`, the chat's next turn to begin within that many seconds.
        """
        return self.stream(chat_id, await self.of(chat_id, me, wait))

    async def stop(self, chat_id: str, me: Annotated[Me, Depends(who)]) -> dict[str, str]:
        """POST /chats/{chat_id}/stop: the running turn cut where it is, its late calls with it.

        Every chat forked from it is cut too.
        """
        await self.of(chat_id, me, 0)
        self.cut(chat_id)
        return {"stopped": chat_id}

    async def ps(self, me: Annotated[Me, Depends(who)]) -> StreamingResponse:
        """GET /ps: the user's chats running now, sent again as each turn begins or ends."""
        return StreamingResponse(self.lists(me), media_type="text/event-stream", headers=AS_MADE)

    def moved(self) -> None:
        """Every reader of GET /ps let go: a turn began or ended."""
        for seen in self.readers:
            if not seen.done():
                seen.set_result(None)
        self.readers.clear()

    async def listed(self, me: Me) -> list[Process]:
        """The user's chats running now, as the ps tool lists them; a fork is its parent's."""
        read: dict[str, list[AnyMessage]] = {}
        for chat_id, turn in list(self.running.items()):
            held = await self.graph.aget_state(config_for(chat_id, me.id))
            if owns(me.id, held.metadata) or set(above(self.children, chat_id)) & set(read):
                read[chat_id] = ps.begun(held.values.get("messages", []), turn.said)
        return list(ps.running(read, self.children, None))

    async def lists(self, me: Me) -> AsyncGenerator[str]:
        """The list now, then again as each turn begins or ends, until the reader leaves."""
        while True:
            # Waiting before the read, so a change made while it reads is not missed.
            seen: asyncio.Future[None] = asyncio.get_running_loop().create_future()
            self.readers.append(seen)
            try:
                yield f"data: {to_json(await self.listed(me)).decode()}\n\n"
                await seen
            finally:
                if seen in self.readers:
                    self.readers.remove(seen)

    def cut(self, chat_id: str) -> None:
        """The chat's turn and its late calls cancelled, and every chat forked from it the same."""
        for chat in [chat_id, *below(self.children, chat_id)]:
            turn = self.running.get(chat)
            if turn is not None:
                turn.task.cancel()
            for call in self.calls.get(chat, ()):
                call.cancel()
