"""What the user is told: notifications read and marked read."""

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from vasishta.agent.http.users import Me, who
from vasishta.host import Connections
from vasishta.world.protocols.webhook.notification import Notification


@dataclass(frozen=True)
class Notifications:
    connections: Connections

    def routes(self) -> APIRouter:
        """What the user is told, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/notifications", self.unread, methods=["GET"])
        route("/notifications/all", self.told, methods=["GET"])
        route("/notifications/{notification_id}/read", self.read, methods=["POST"])
        return router

    async def told(self, me: Annotated[Me, Depends(who)]) -> list[Notification]:
        """GET /notifications/all: everything, read or not, newest event first."""
        async with self.connections() as connection:
            return await Notification.told(connection, me.id)

    async def unread(self, me: Annotated[Me, Depends(who)]) -> list[Notification]:
        """GET /notifications: what the user has not read, newest event first."""
        async with self.connections() as connection:
            return await Notification.unread(connection, me.id)

    async def read(self, notification_id: UUID, me: Annotated[Me, Depends(who)]) -> Notification:
        """POST /notifications/{notification_id}/read."""
        async with self.connections() as connection:
            return await Notification.read(connection, me.id, notification_id)
