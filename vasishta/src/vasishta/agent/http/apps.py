"""The apps: every row listed, and an installed package's files served to its window."""

from dataclasses import dataclass

from fastapi import APIRouter
from fastapi.responses import FileResponse

from vasishta.host import Connections, Host
from vasishta.world.apps import registry
from vasishta.world.apps.registry import Shown
from vasishta.world.packages.install import located

#: A package's page runs in an origin of its own, scripts and nothing else, wherever it is opened.
SANDBOX = {
    "content-security-policy": "sandbox allow-scripts",
    #: Asked for again each time, so a package installed anew is the one its window shows.
    "cache-control": "no-cache",
}


@dataclass(frozen=True)
class Apps:
    host: Host
    connections: Connections

    def routes(self) -> APIRouter:
        """The listing, behind sign-in."""
        router = APIRouter()
        router.add_api_route("/apps", self.listed, methods=["GET"])
        return router

    def files(self) -> APIRouter:
        """A package's files behind sign-in: the window's request for the page brings the cookie."""
        router = APIRouter()
        router.add_api_route("/apps/{name}/{path:path}", self.served, methods=["GET"])
        return router

    async def listed(self) -> list[Shown]:
        """GET /apps: every app by name, the desktop's and the packages'."""
        async with self.connections() as connection:
            return await registry.listed(connection)

    async def served(self, name: str, path: str) -> FileResponse:
        """GET /apps/{name}/{path}: one of the package's unpacked files, sandboxed by header."""
        return FileResponse(located(self.host.config, name, path), headers=SANDBOX)
