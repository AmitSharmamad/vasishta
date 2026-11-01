"""The world's one mounted route, a vendor's request; the user's webhooks listed, stopped, read."""

from collections.abc import Awaitable, Callable, MutableMapping
from dataclasses import dataclass
from typing import Annotated, cast
from uuid import UUID

from fastapi import APIRouter, Depends

from vasishta.agent.http.users import Me, who
from vasishta.host import Connections, Host
from vasishta.world.protocols.webhook.endpoint import Inbound, Scope, Send, endpoint
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.protocols.webhook.webhook import Webhook

#: What a webhook leaves out on the wire: the sealed secret, in a listing and alone.
LISTED_SECRET = {"__all__": {"secret"}}
SECRET = {"secret"}


@dataclass(frozen=True)
class Webhooks:
    host: Host
    connections: Connections

    def routes(self) -> APIRouter:
        """The user's webhooks, one line per route; the vendor's inbound is mounted apart."""
        router = APIRouter()
        route = router.add_api_route
        route("/webhooks", self.installed, methods=["GET"], response_model_exclude=LISTED_SECRET)
        route(
            "/webhooks/{webhook_id}/stop",
            self.stop,
            methods=["POST"],
            response_model_exclude=SECRET,
        )
        route("/webhooks/{webhook_id}/events", self.events, methods=["GET"])
        return router

    async def inbound(
        self,
        scope: MutableMapping[str, object],
        receive: Callable[[], Awaitable[MutableMapping[str, object]]],
        send: Callable[[MutableMapping[str, object]], Awaitable[None]],
    ) -> None:
        """/webhooks/{token}: the world's inbound as it is, on one connection for this request."""
        seen: Scope = {
            "method": str(scope["method"]),
            "path": str(scope["path"]),
            "headers": cast("list[tuple[bytes, bytes]]", scope["headers"]),
        }
        async with self.connections() as connection:
            await endpoint(
                self.host, connection, seen, cast("Inbound", receive), cast("Send", send)
            )

    async def installed(self, me: Annotated[Me, Depends(who)]) -> list[Webhook]:
        """GET /webhooks: the user's webhooks, by label; the sealed secret is not shown."""
        async with self.connections() as connection:
            return await Webhook.installed(connection, me.id)

    async def stop(self, webhook_id: UUID, me: Annotated[Me, Depends(who)]) -> Webhook:
        """POST /webhooks/{webhook_id}/stop."""
        async with self.connections() as connection:
            return await (await Webhook.mine(connection, me.id, webhook_id)).stop(connection)

    async def events(self, webhook_id: UUID, me: Annotated[Me, Depends(who)]) -> list[Event]:
        """GET /webhooks/{webhook_id}/events: newest first."""
        async with self.connections() as connection:
            webhook = await Webhook.mine(connection, me.id, webhook_id)
            return await Event.for_webhook(connection, webhook.id)
