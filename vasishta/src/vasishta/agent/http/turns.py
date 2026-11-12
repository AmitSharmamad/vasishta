"""The turns that are running: each made apart from its readers, followed or stopped by chat."""

import asyncio
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from functools import partial
from typing import Annotated, Self

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from vasishta.agent.http.users import Me, who
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.owner import config_for, owns
from vasishta.world.core.refusals import Refusal, Refused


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
    #: The user's message it began with, as saved; none when a decision began it.
    said: str | None
    frames: list[str]
    grew: asyncio.Condition
    ended: asyncio.Event
    #: What makes the frames: it goes on when a reader leaves, and stopping the turn cancels it.
    task: asyncio.Task[None]

    @classmethod
    def run(cls, events: AsyncIterator[str], before: int, said: str | None) -> Self:
        """The turn begun, apart from any reader."""
        frames: list[str] = []
        grew, ended = asyncio.Condition(), asyncio.Event()
        task = asyncio.create_task(kept(events, frames, grew, ended))
        return cls(before, said, frames, grew, ended, task)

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

    def routes(self) -> APIRouter:
        """The running turns, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/chats/{chat_id}/turn", self.follow, methods=["GET"])
        route("/chats/{chat_id}/stop", self.stop, methods=["POST"])
        return router

    def begin(
        self, chat_id: str, events: AsyncIterator[str], before: int, said: str | None
    ) -> StreamingResponse:
        """A turn begun apart from its response, which only reads it; one at a time for a chat."""
        if chat_id in self.running:
            raise Refused(Refusal.NOT_LIVE, "this chat is still working on its last turn")
        turn = Turn.run(events, before, said)
        self.running[chat_id] = turn
        turn.task.add_done_callback(partial(self.finished, chat_id))
        return self.stream(chat_id, turn)

    def finished(self, chat_id: str, task: asyncio.Task[None]) -> None:
        """A turn that ended, or was stopped, is no longer running."""
        del task
        del self.running[chat_id]

    def stream(self, chat_id: str, turn: Turn) -> StreamingResponse:
        return StreamingResponse(
            turn.read(), media_type="text/event-stream", headers={"X-Chat": chat_id}
        )

    async def of(self, chat_id: str, me: Me) -> Turn:
        """The chat's running turn, for its own user; another's chat, or none running, refuses."""
        held = await self.graph.aget_state(config_for(chat_id, me.id))
        if not owns(me.id, held.metadata):
            raise Refused(Refusal.MALFORMED_CALL, f"no chat {chat_id}")
        if chat_id not in self.running:
            raise Refused(Refusal.NOT_LIVE, "no turn of this chat is running")
        return self.running[chat_id]

    async def follow(self, chat_id: str, me: Annotated[Me, Depends(who)]) -> StreamingResponse:
        """GET /chats/{chat_id}/turn: the running turn's events from its first, as they come."""
        return self.stream(chat_id, await self.of(chat_id, me))

    async def stop(self, chat_id: str, me: Annotated[Me, Depends(who)]) -> dict[str, str]:
        """POST /chats/{chat_id}/stop: the running turn cut where it is."""
        turn = await self.of(chat_id, me)
        turn.task.cancel()
        return {"stopped": chat_id}
