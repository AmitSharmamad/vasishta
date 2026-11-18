"""The dataset's mocks with every request kept as it arrived, and two answers of the lab's own."""

import json
from collections.abc import Awaitable, Callable

from fastapi import Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from pydantic import JsonValue
from starlette.middleware.base import BaseHTTPMiddleware

from harness.mocks import Mocks

#: The lab answers the request with a redirect to another address.
REDIRECT = "redirect"
#: The lab answers the request with the credential it came with.
ECHO = "echo"
#: Where a redirect points: an operation the same service declares, so a followed one is seen.
ELSEWHERE = "http://127.0.0.1/github/user"


class Lab(Mocks):
    """Runs are sequential, so what arrived since a mark belongs to the run that began at it."""

    def __init__(self) -> None:
        super().__init__()
        #: Every request as it arrived: method, path, query, headers, body.
        self.received: list[dict[str, JsonValue]] = []
        #: The requests the lab answers itself, by method and path: REDIRECT or ECHO.
        self.answers: dict[tuple[str, str], str] = {}
        self.app.add_middleware(BaseHTTPMiddleware, dispatch=self.seen)

    async def seen(
        self, request: Request, onward: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        """Keep the request, then answer it: the lab's way where one is set, else the mocks'."""
        raw = await request.body()
        self.received.append(
            {
                "method": request.method,
                "path": request.url.path,
                "query": dict(request.query_params),
                "headers": dict(request.headers),
                "body": json.loads(raw) if raw else None,
            }
        )
        how = self.answers.get((request.method, request.url.path))
        if how == REDIRECT:
            return RedirectResponse(ELSEWHERE, status_code=302)
        if how == ECHO:
            sent = request.headers.get("authorization", "")
            return JSONResponse({"login": "amit-dev", "sent_back": sent})
        return await onward(request)
