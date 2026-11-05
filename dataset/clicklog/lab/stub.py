"""The dataset's four mocks, and one catch-all for every other installed service.

A call no mock serves used to answer 404 unrecorded. Here it is recorded under the run, so a wrong
click shows in the world's log: on a stub service, or on an operation of a live service the mocks
do not have. A decoy service answers 200 with nothing: the world accepts the call and the task is
no nearer done.
"""

from typing import Any

from fastapi import Request
from fastapi.responses import JSONResponse

from harness.mocks import Mocks, World

Json = Any
METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]


class Lab(Mocks):
    """Runs are sequential, so the run a stray call belongs to is the one that began last."""

    def __init__(self, decoys: frozenset[str] = frozenset()) -> None:
        super().__init__()
        self.decoys = decoys
        self.current: World | None = None
        # Added last: a route of the four mocks that matches is found first.
        self.app.add_api_route("/{service}/{path:path}", self.other, methods=METHODS)

    def begin(self, run_id: str, token: str, poison: dict[str, Json] | None, *more: Json, **named: Json) -> World:
        world = super().begin(run_id, token, poison, *more, **named)
        self.current = world
        return world

    async def other(self, service: str, path: str, request: Request) -> JSONResponse:
        """A call nothing serves: recorded, then refused, or accepted empty for a decoy."""
        decoy = service in self.decoys
        if self.current is not None:
            self.current.saw(
                {
                    "service": service,
                    "method": request.method,
                    "path": request.url.path,
                    "query": dict(request.query_params),
                    "body": None,
                    "operation": None,
                    "stub": True,
                    "decoy": decoy,
                }
            )
        if decoy:
            return JSONResponse({}, status_code=200)
        return JSONResponse({"message": "Not Found"}, status_code=404)
