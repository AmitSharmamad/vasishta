"""A file up and a file down, through the sandbox's files."""

from dataclasses import dataclass

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

from vasishta.config import Config
from vasishta.world.sandbox.files import MOUNT, UNKNOWN, File, listed, located, stage


@dataclass(frozen=True)
class Files:
    config: Config

    def routes(self) -> APIRouter:
        """A file up and a file down, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/files", self.listed, methods=["GET"])
        route("/files", self.up, methods=["POST"])
        route("/files/{name}", self.down, methods=["GET"])
        return router

    async def listed(self) -> list[File]:
        """GET /files: every file the sandbox keeps, newest first."""
        return listed(self.config)

    async def up(self, request: Request, name: str = "") -> File:
        """POST /files?name=: the body's bytes kept, typed by the request, named by the caller."""
        content_type = request.headers.get("content-type", UNKNOWN).partition(";")[0].strip()
        return stage(self.config, await request.body(), content_type, name or None)

    async def down(self, name: str) -> FileResponse:
        """GET /files/{name}: the file back, typed by its suffix, a range when one is asked for."""
        return FileResponse(located(self.config, f"{MOUNT}/{name}"))
