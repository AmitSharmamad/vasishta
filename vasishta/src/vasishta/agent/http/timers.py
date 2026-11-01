"""The user's timers listed and searched, stopped, removed, and each one's fires read."""

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from vasishta.agent.http.users import Me, who
from vasishta.host import Connections, Host
from vasishta.pointers import short
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.timer.scheduler import disarm
from vasishta.world.timer.timer import Timer


@dataclass(frozen=True)
class Timers:
    host: Host
    connections: Connections

    def routes(self) -> APIRouter:
        """The user's timers, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/timers", self.installed, methods=["GET"])
        route("/timers/{timer_id}/stop", self.stop, methods=["POST"])
        route("/timers/{timer_id}", self.remove, methods=["DELETE"])
        route("/timers/{timer_id}/events", self.events, methods=["GET"])
        return router

    async def installed(
        self, me: Annotated[Me, Depends(who)], query: str = "", offset: int = 0, limit: int = 50
    ) -> list[Timer]:
        """GET /timers: nearest the query when one is given, else by label, paged."""
        async with self.connections() as connection:
            if query:
                vector = (await self.host.embed([query]))[0]
                return await Timer.nearest(connection, me.id, vector, limit)
            return await Timer.listed(connection, me.id, "", offset, limit)

    async def stop(self, timer_id: UUID, me: Annotated[Me, Depends(who)]) -> Timer:
        """POST /timers/{timer_id}/stop: no more fires; the row and its past fires stay."""
        async with self.connections() as connection:
            timer = await Timer.get(connection, me.id, short(timer_id))
            if timer.state == "live":
                disarm(self.host, timer)
            return await timer.stop(connection)

    async def remove(self, timer_id: UUID, me: Annotated[Me, Depends(who)]) -> dict[str, str]:
        """DELETE /timers/{timer_id}: the row and everything that hangs off it."""
        async with self.connections() as connection:
            timer = await Timer.get(connection, me.id, short(timer_id))
            if timer.state == "live":
                disarm(self.host, timer)
            await timer.remove(connection)
        return {"removed": str(timer_id)}

    async def events(self, timer_id: UUID, me: Annotated[Me, Depends(who)]) -> list[Event]:
        """GET /timers/{timer_id}/events: the fires, newest first."""
        async with self.connections() as connection:
            timer = await Timer.get(connection, me.id, short(timer_id))
            return await Event.for_timer(connection, timer.id)
