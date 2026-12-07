"""The marketplace: its packages listed and searched, one in full, read again, one's file kept."""

from dataclasses import dataclass, field

from fastapi import APIRouter
from pydantic import BaseModel

from vasishta.host import Connections, Host
from vasishta.world.marketplace import catalog
from vasishta.world.marketplace.catalog import Kept, Shown
from vasishta.world.sandbox.files import File


class Listing(BaseModel):
    """GET /marketplace: one page, how many it holds, how many match in all."""

    model_config = {"frozen": True}

    count: int
    total: int
    offset: int
    packages: list[Shown]


@dataclass(frozen=True)
class Marketplace:
    host: Host
    connections: Connections
    #: The catalog as last read; every route reads through it.
    kept: Kept = field(default_factory=Kept)

    def routes(self) -> APIRouter:
        """The marketplace, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/marketplace", self.listed, methods=["GET"])
        route("/marketplace/refresh", self.refresh, methods=["POST"])
        route("/marketplace/{name}", self.get, methods=["GET"])
        route("/marketplace/{name}/file", self.file, methods=["POST"])
        return router

    async def listed(
        self, q: str = "", domain: str = "", offset: int = 0, limit: int = 50
    ) -> Listing:
        """GET /marketplace: a page of packages matching q and domain, where each stands."""
        found = catalog.matching(await catalog.current(self.host, self.kept), q, domain)
        async with self.connections() as connection:
            packages = await catalog.shown(connection, found[offset : offset + limit])
        return Listing(count=len(packages), total=len(found), offset=offset, packages=packages)

    async def refresh(self) -> dict[str, int]:
        """POST /marketplace/refresh: the catalog read again now; how many packages it lists."""
        return {"packages": len((await catalog.refreshed(self.host, self.kept)).packages)}

    async def get(self, name: str) -> Shown:
        """GET /marketplace/{name}: the package as listed and where it stands."""
        listed = catalog.named(await catalog.current(self.host, self.kept), name)
        async with self.connections() as connection:
            return (await catalog.shown(connection, [listed]))[0]

    async def file(self, name: str) -> File:
        """POST /marketplace/{name}/file: the package kept in /files, for the install tool."""
        listed = catalog.named(await catalog.current(self.host, self.kept), name)
        return await catalog.file(self.host, listed)
