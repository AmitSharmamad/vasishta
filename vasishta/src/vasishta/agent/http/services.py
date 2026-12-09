"""The installed services: listed, one in full, how one is proven and told, one removed."""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from vasishta.agent.http.users import Me, who
from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.api.calling import Calling
from vasishta.world.security.auth import Auth, Kind, Standing
from vasishta.world.security.registry import AuthConfig
from vasishta.world.services.registry import ServiceConfig
from vasishta.world.services.service import Page, Service

#: What a listing leaves out of every row: the spec text.
LISTED_SPEC = {"services": {"__all__": {"spec"}}}


class Installed(BaseModel):
    """GET /services/{name}: the service and where it stands for the user, on the wire."""

    model_config = {"frozen": True}

    id: UUID
    name: str
    config: ServiceConfig
    spec: str | None
    state: Literal["staged", "current"]
    installed_at: datetime
    auth: str | None
    registered: bool
    credential: Literal["missing", "held", "expired"]
    expires_at: datetime | None

    @classmethod
    def of(cls, service: Service, standing: Standing) -> Self:
        return cls(**service.model_dump(), **standing.model_dump())


class Listing(BaseModel):
    """GET /services: one page, how many it holds, how many match in all."""

    model_config = {"frozen": True}

    count: int
    total: int
    offset: int
    services: list[Installed]


class SameAs(BaseModel):
    """How a service is proven when the answer is another service: as that one is."""

    model_config = {"frozen": True, "extra": "forbid"}

    service: str


@dataclass(frozen=True)
class Services:
    host: Host
    connections: Connections

    def routes(self) -> APIRouter:
        """The services and how each is proven, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/services", self.installed, methods=["GET"], response_model_exclude=LISTED_SPEC)
        route("/services/{name}", self.get, methods=["GET"])
        route("/services/{name}", self.remove, methods=["DELETE"])
        route("/services/{name}/auth/{kind}", self.auth, methods=["GET"])
        route("/services/{name}/auth/{kind}", self.prove, methods=["PUT"])
        return router

    def now(self) -> datetime:
        return datetime.fromtimestamp(self.host.now(), UTC)

    async def installed(
        self, me: Annotated[Me, Depends(who)], q: str = "", offset: int = 0, limit: int = 50
    ) -> Listing:
        """GET /services: a page of services whose name contains q, where each stands; no spec."""
        async with self.connections() as connection:
            page = await Page.read(connection, q, offset, limit)
            ids = [service.id for service in page.services]
            standing = await Standing.read(connection, me.id, ids, self.now())
        services = [Installed.of(one, standing[one.id]) for one in page.services]
        return Listing(count=len(services), total=page.total, offset=offset, services=services)

    async def get(self, name: str, me: Annotated[Me, Depends(who)]) -> Installed:
        """GET /services/{name}: the row with its spec and where it stands for the user."""
        async with self.connections() as connection:
            service = await Service.get(connection, name)
            standing = await Standing.read(connection, me.id, [service.id], self.now())
        return Installed.of(service, standing[service.id])

    async def auth(self, name: str, kind: Kind) -> Auth:
        """GET /services/{name}/auth/{kind}: how the service is proven on that path; no secret."""
        async with self.connections() as connection:
            service = await Service.get(connection, name)
            return await Auth.for_service(connection, service.id, kind)

    async def prove(self, name: str, kind: Kind, config: AuthConfig | SameAs) -> Auth:
        """PUT /services/{name}/auth/{kind}: how the service is proven, as the user says.

        A scheme of its own, or the same as another service: one row, one credential for both.
        """
        if kind == "api" and not isinstance(config, Calling | SameAs):
            raise Refused(Refusal.MALFORMED_CALL, f"{config.type} does not call an API")
        async with self.connections() as connection:
            service = await Service.get(connection, name)
            if isinstance(config, SameAs):
                other = await Service.get(connection, config.service)
                return await Auth.share(connection, service.id, kind, other.id)
            bare = isinstance(config, Calling) and not config.allowed_hosts
            if bare and isinstance(service.config, RestConfig | GrpcConfig | GraphqlConfig):
                host = urlsplit(str(service.config.url)).hostname or ""
                config = config.model_copy(update={"allowed_hosts": [host]})
            return await Auth.write(connection, service.id, kind, config)

    async def remove(self, name: str) -> dict[str, str]:
        """DELETE /services/{name}: the row and everything that hangs off it."""
        async with self.connections() as connection:
            await Service.remove(connection, name)
            await Auth.sweep(connection)
        return {"removed": name}
