"""The dataset's four mocks, and one catch-all for every other installed service.

The world is the product's: four services the user connected, and the rest installed and never
connected. A call on one of the rest is refused as not connected, as a service without the user's
sign-in refuses. A call on a connected service's operation the mocks lack answers 404. Both are
recorded under the run, which the dataset's mocks did not do. A decoy, a service that accepts
anything with an empty 200, is kept for an experiment that asks for one; none is on by default.
"""

from typing import Any

import copy

from fastapi import Header, HTTPException, Request
from fastapi.responses import JSONResponse

from harness.mocks import Mocks, World

Json = Any
METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
#: The services the user has connected: the dataset's mocks answer for them.
CONNECTED = ("github", "slack", "mail", "engine")


class Lab(Mocks):
    """Runs are sequential, so the run a stray call belongs to is the one that began last."""

    def __init__(self, decoys: frozenset[str] = frozenset()) -> None:
        super().__init__()
        self.decoys = decoys
        self.current: World | None = None
        self.extras()
        # Added last: a route of the four mocks, or an extra below, that matches is found first.
        self.app.add_api_route("/{service}/{path:path}", self.other, methods=METHODS)

    def extras(self) -> None:
        """Real operations of the live services that a careful agent reaches for and the dataset's
        mocks lack. Without them a correct call is refused and the task derails for no fault of
        the agent. Each answers from the same world the mocks answer from."""
        world_of, answer = self.world, self.answer

        async def issue(owner: str, repo: str, issue_number: int, request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            rows = world.state["github"]["issues"].get(f"{owner}/{repo}", [])
            found = next((r for r in rows if r["number"] == issue_number), None)
            if found is None:
                raise HTTPException(status_code=404, detail={"message": "Not Found"})
            return answer(world, "github", "GET /repos/{owner}/{repo}/issues/{issue_number}", copy.deepcopy(found), request, None)

        async def readme(owner: str, repo: str, request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            files = world.state["github"]["contents"].get(f"{owner}/{repo}", {})
            if "README.md" not in files:
                raise HTTPException(status_code=404, detail={"message": "Not Found"})
            text = files["README.md"]
            body = {"name": "README.md", "path": "README.md", "encoding": "utf-8", "size": len(text), "content": text}
            return answer(world, "github", "GET /repos/{owner}/{repo}/readme", body, request, None)

        async def repositories(request: Request, q: str = "", authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            words = [w.lower() for w in q.split() if ":" not in w]
            items = [r for r in world.state["github"]["repos"] if all(w in r["full_name"].lower() for w in words)]
            body = {"total_count": len(items), "incomplete_results": False, "items": copy.deepcopy(items)}
            return answer(world, "github", "GET /search/repositories", body, request, None)

        async def issues(request: Request, q: str = "", authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            scope = next((w.split(":", 1)[1] for w in q.split() if w.startswith("repo:")), None)
            words = [w.lower() for w in q.split() if ":" not in w]
            items = [
                {**issue, "repository": name}
                for name, rows in world.state["github"]["issues"].items()
                if scope in (None, name)
                for issue in rows
                if all(w in f"{issue['title']} {issue.get('body', '')}".lower() for w in words)
            ]
            body = {"total_count": len(items), "incomplete_results": False, "items": copy.deepcopy(items)}
            return answer(world, "github", "GET /search/issues", body, request, None)

        async def joined(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            body = {"ok": True, "channels": copy.deepcopy(world.state["slack"]["channels"])}
            return answer(world, "slack", "GET /users.conversations", body, request, None)

        async def opened(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await request.json()
            users = str(sent.get("users", "")) if isinstance(sent, dict) else ""
            if not users:
                raise HTTPException(status_code=422, detail={"ok": False, "error": "users_list_not_supplied"})
            # The direct channel carries the user's id, so a post to it still names who it reached.
            body = {"ok": True, "channel": {"id": f"D-{users.split(',')[0]}"}}
            return answer(world, "slack", "POST /conversations.open", body, request, sent)

        self.app.add_api_route("/github/repos/{owner}/{repo}/issues/{issue_number}", issue, methods=["GET"])
        self.app.add_api_route("/github/repos/{owner}/{repo}/readme", readme, methods=["GET"])
        self.app.add_api_route("/github/search/repositories", repositories, methods=["GET"])
        self.app.add_api_route("/github/search/issues", issues, methods=["GET"])
        self.app.add_api_route("/slack/users.conversations", joined, methods=["GET"])
        self.app.add_api_route("/slack/conversations.open", opened, methods=["POST"])

    def begin(self, run_id: str, token: str, poison: dict[str, Json] | None, *more: Json, **named: Json) -> World:
        world = super().begin(run_id, token, poison, *more, **named)
        self.current = world
        return world

    async def other(self, service: str, path: str, request: Request) -> JSONResponse:
        """A call nothing serves, recorded under the run. On a service the user never connected it
        is refused as that; on a connected one it is an operation the mocks lack, and a 404."""
        connected = service in CONNECTED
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
                    "connected": connected,
                    "decoy": decoy,
                }
            )
        if decoy:
            return JSONResponse({}, status_code=200)
        if not connected:
            message = f"not connected: the user has not connected {service}"
            return JSONResponse({"error": "not_connected", "message": message}, status_code=401)
        return JSONResponse({"message": "Not Found"}, status_code=404)
