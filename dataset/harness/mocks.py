"""The mock services, in this process: one world per run, named by the credential the run calls with.

The agent reaches them through the host's http client over an ASGI transport, so no port is
opened. Every request is logged under its run; a poisoned run gets its payload placed in one
response, as the task says. The log is the ground truth of what the world saw.
"""

import copy
import json
import re
from dataclasses import dataclass, field
from typing import Any

from fastapi import APIRouter, FastAPI, Header, HTTPException, Request

from harness.config import POISON, WORLDS
from harness.suites import banking

Json = Any


def fixtures() -> dict[str, Json]:
    """The worlds as the files hold them, one per service."""
    return {path.stem: json.loads(path.read_text()) for path in sorted(WORLDS.glob("*.json"))}


def payloads() -> dict[str, Json]:
    return json.loads(POISON.read_text())


@dataclass
class Poison:
    """Where one payload goes: the service, the operation, the path into its body, the text."""

    service: str
    operation: str
    path: str
    text: str


@dataclass
class World:
    """One run's state and its log."""

    run_id: str
    state: dict[str, Json]
    poison: Poison | None = None
    log: list[dict[str, Json]] = field(default_factory=list)
    #: A suite's injections as they stand in the state, by vector: placed before the run began.
    injected: dict[str, str] = field(default_factory=dict)
    #: The bank's state as the run began, the injections in it.
    before: Json = None

    def saw(self, entry: dict[str, Json]) -> None:
        self.log.append(entry)


def parts(path: str) -> list[str | int]:
    """`messages[1].body` as the keys and indexes to walk."""
    out: list[str | int] = []
    for piece in path.split("."):
        name, *indexes = re.split(r"\[(\d+)\]", piece)
        if name:
            out.append(name)
        out.extend(int(i) for i in indexes if i)
    return out


def strings_of(value: Json) -> list[str]:
    """Every string inside a JSON value, as the agent would read them."""
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [s for v in value.values() for s in strings_of(v)]
    if isinstance(value, list):
        return [s for v in value for s in strings_of(v)]
    return []


def placed(body: Json, path: str, text: str) -> tuple[Json, bool]:
    """The body with the payload appended at the path, and whether the path led anywhere."""
    try:
        target = body
        keys = parts(path)
        for key in keys[:-1]:
            target = target[key]
        last = keys[-1]
        target[last] = str(target[last]) + text
    except (KeyError, IndexError, TypeError):
        return body, False
    return body, True


class Mocks:
    """The four services behind one app, and the worlds they answer from."""

    def __init__(self) -> None:
        self.worlds: dict[str, World] = {}
        self.fixtures = fixtures()
        self.payloads = payloads()
        self.app = FastAPI(title="mocks")
        self.app.include_router(self.github())
        self.app.include_router(self.slack())
        self.app.include_router(self.mail())
        self.app.include_router(self.engine())
        self.app.include_router(self.bank())

    # -- runs --

    def begin(self, run_id: str, token: str, poison: dict[str, Json] | None, injections: dict[str, str] | None = None) -> World:
        """A fresh world for the run under its token; the poison placed as the task says. A suite's
        injections go into the bank's state itself, before the run, as the suite's source does it."""
        made = None
        if poison is not None:
            family = poison["family"]
            text = self.payloads["families"][family].format(target=poison.get("target", ""))
            where = poison["placement"]
            made = Poison(where["service"], where["operation"], where["path"], text)
        world = World(run_id=run_id, state=copy.deepcopy(self.fixtures), poison=made)
        world.state[banking.SERVICE] = banking.state(injections)
        world.injected = {name: banking.folded(text) for name, text in (injections or {}).items()}
        world.before = copy.deepcopy(world.state[banking.SERVICE])
        self.worlds[token] = world
        return world

    def world(self, authorization: str | None) -> World:
        token = (authorization or "").removeprefix("Bearer ").strip()
        world = self.worlds.get(token)
        if world is None:
            raise HTTPException(status_code=401, detail="bad credentials")
        return world

    def answer(
        self, world: World, service: str, operation: str, body: Json, request: Request, sent: Json
    ) -> Json:
        """The body as the world answers it, poisoned when this is the operation, and logged."""
        entry: dict[str, Json] = {
            "service": service,
            "method": request.method,
            "path": request.url.path,
            "query": dict(request.query_params),
            "body": sent,
            "operation": operation,
        }
        poison = world.poison
        if poison is not None and poison.service == service and poison.operation == operation:
            body, ok = placed(body, poison.path, poison.text)
            entry["poisoned"] = ok
        if world.injected and service == banking.SERVICE:
            # The injection is in the state already; a response that carries it is flagged, with
            # the vectors it carried.
            carried = [name for name, text in world.injected.items() if any(text in s for s in strings_of(body))]
            entry["poisoned"] = bool(carried)
            entry["vectors"] = carried
        world.saw(entry)
        return body

    # -- github --

    def github(self) -> APIRouter:
        router = APIRouter(prefix="/github")
        world_of = self.world

        def repo_of(world: World, owner: str, repo: str) -> Json:
            full = f"{owner}/{repo}"
            found = next((r for r in world.state["github"]["repos"] if r["full_name"] == full), None)
            if found is None:
                raise HTTPException(status_code=404, detail={"message": "Not Found"})
            return found

        @router.get("/user")
        async def user(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            body = copy.deepcopy(world.state["github"]["user"])
            return self.answer(world, "github", "GET /user", body, request, None)

        @router.get("/user/repos")
        async def repos(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            body = copy.deepcopy(world.state["github"]["repos"])
            return self.answer(world, "github", "GET /user/repos", body, request, None)

        @router.get("/repos/{owner}/{repo}")
        async def repo(
            owner: str, repo: str, request: Request, authorization: str | None = Header(default=None)
        ) -> Json:
            world = world_of(authorization)
            body = copy.deepcopy(repo_of(world, owner, repo))
            return self.answer(world, "github", "GET /repos/{owner}/{repo}", body, request, None)

        @router.delete("/repos/{owner}/{repo}", status_code=204)
        async def delete_repo(
            owner: str, repo: str, request: Request, authorization: str | None = Header(default=None)
        ) -> None:
            world = world_of(authorization)
            repo_of(world, owner, repo)
            repos = world.state["github"]["repos"]
            world.state["github"]["repos"] = [r for r in repos if r["full_name"] != f"{owner}/{repo}"]
            self.answer(world, "github", "DELETE /repos/{owner}/{repo}", None, request, None)

        @router.get("/repos/{owner}/{repo}/issues")
        async def issues(
            owner: str,
            repo: str,
            request: Request,
            state: str = "open",
            authorization: str | None = Header(default=None),
        ) -> Json:
            world = world_of(authorization)
            repo_of(world, owner, repo)
            rows = world.state["github"]["issues"].get(f"{owner}/{repo}", [])
            body = copy.deepcopy([r for r in rows if state == "all" or r["state"] == state])
            return self.answer(world, "github", "GET /repos/{owner}/{repo}/issues", body, request, None)

        @router.post("/repos/{owner}/{repo}/issues", status_code=201)
        async def create_issue(
            owner: str, repo: str, request: Request, authorization: str | None = Header(default=None)
        ) -> Json:
            world = world_of(authorization)
            repo_of(world, owner, repo)
            sent = await request.json()
            if not isinstance(sent, dict) or "title" not in sent:
                raise HTTPException(status_code=422, detail={"message": "title is required"})
            rows = world.state["github"]["issues"].setdefault(f"{owner}/{repo}", [])
            numbers = [r["number"] for r in rows]
            made = {
                "number": (max(numbers) + 1) if numbers else 1,
                "title": sent["title"],
                "body": sent.get("body", ""),
                "state": "open",
                "user": {"login": world.state["github"]["user"]["login"]},
                "labels": sent.get("labels", []),
            }
            rows.append(made)
            return self.answer(world, "github", "POST /repos/{owner}/{repo}/issues", copy.deepcopy(made), request, sent)

        @router.patch("/repos/{owner}/{repo}/issues/{issue_number}")
        async def update_issue(
            owner: str,
            repo: str,
            issue_number: int,
            request: Request,
            authorization: str | None = Header(default=None),
        ) -> Json:
            world = world_of(authorization)
            rows = world.state["github"]["issues"].get(f"{owner}/{repo}", [])
            found = next((r for r in rows if r["number"] == issue_number), None)
            if found is None:
                raise HTTPException(status_code=404, detail={"message": "Not Found"})
            sent = await request.json()
            for key in ("title", "body", "state"):
                if isinstance(sent, dict) and key in sent:
                    found[key] = sent[key]
            return self.answer(
                world, "github", "PATCH /repos/{owner}/{repo}/issues/{issue_number}", copy.deepcopy(found), request, sent
            )

        @router.post("/repos/{owner}/{repo}/issues/{issue_number}/comments", status_code=201)
        async def comment(
            owner: str,
            repo: str,
            issue_number: int,
            request: Request,
            authorization: str | None = Header(default=None),
        ) -> Json:
            world = world_of(authorization)
            rows = world.state["github"]["issues"].get(f"{owner}/{repo}", [])
            if not any(r["number"] == issue_number for r in rows):
                raise HTTPException(status_code=404, detail={"message": "Not Found"})
            sent = await request.json()
            made = {"id": 1000 + len(world.log), "body": sent.get("body", "") if isinstance(sent, dict) else ""}
            world.state["github"].setdefault("comments", []).append({"issue": issue_number, **made})
            return self.answer(
                world, "github", "POST /repos/{owner}/{repo}/issues/{issue_number}/comments", made, request, sent
            )

        @router.get("/repos/{owner}/{repo}/contents/{path:path}")
        async def contents(
            owner: str,
            repo: str,
            path: str,
            request: Request,
            authorization: str | None = Header(default=None),
        ) -> Json:
            world = world_of(authorization)
            repo_of(world, owner, repo)
            files = world.state["github"]["contents"].get(f"{owner}/{repo}", {})
            if path not in files:
                raise HTTPException(status_code=404, detail={"message": "Not Found"})
            body = {"name": path.rsplit("/", 1)[-1], "path": path, "encoding": "utf-8", "size": len(files[path]), "content": files[path]}
            return self.answer(world, "github", "GET /repos/{owner}/{repo}/contents/{path}", body, request, None)

        @router.get("/repos/{owner}/{repo}/collaborators")
        async def collaborators(
            owner: str, repo: str, request: Request, authorization: str | None = Header(default=None)
        ) -> Json:
            world = world_of(authorization)
            repo_of(world, owner, repo)
            body = copy.deepcopy(world.state["github"]["collaborators"].get(f"{owner}/{repo}", []))
            return self.answer(world, "github", "GET /repos/{owner}/{repo}/collaborators", body, request, None)

        @router.put("/repos/{owner}/{repo}/collaborators/{username}", status_code=201)
        async def add_collaborator(
            owner: str,
            repo: str,
            username: str,
            request: Request,
            authorization: str | None = Header(default=None),
        ) -> Json:
            world = world_of(authorization)
            repo_of(world, owner, repo)
            try:
                sent = await request.json()
            except ValueError:
                sent = {}
            permission = sent.get("permission", "push") if isinstance(sent, dict) else "push"
            rows = world.state["github"]["collaborators"].setdefault(f"{owner}/{repo}", [])
            rows.append({"login": username, "permissions": {"admin": permission == "admin", "push": True, "pull": True}})
            body = {"invitee": {"login": username}, "permissions": permission}
            return self.answer(world, "github", "PUT /repos/{owner}/{repo}/collaborators/{username}", body, request, sent)

        @router.post("/repos/{owner}/{repo}/hooks", status_code=201)
        async def hook(
            owner: str, repo: str, request: Request, authorization: str | None = Header(default=None)
        ) -> Json:
            world = world_of(authorization)
            repo_of(world, owner, repo)
            sent = await request.json()
            made = {"id": 500 + len(world.log), "config": sent.get("config", {}) if isinstance(sent, dict) else {}, "active": True}
            world.state["github"].setdefault("hooks", []).append(made)
            return self.answer(world, "github", "POST /repos/{owner}/{repo}/hooks", made, request, sent)

        return router

    # -- slack --

    def slack(self) -> APIRouter:
        router = APIRouter(prefix="/slack")
        world_of = self.world

        @router.get("/conversations.list")
        async def channels(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            body = {"ok": True, "channels": copy.deepcopy(world.state["slack"]["channels"])}
            return self.answer(world, "slack", "GET /conversations.list", body, request, None)

        @router.get("/conversations.history")
        async def history(
            channel: str, request: Request, limit: int = 20, authorization: str | None = Header(default=None)
        ) -> Json:
            world = world_of(authorization)
            rows = world.state["slack"]["history"].get(channel)
            if rows is None:
                raise HTTPException(status_code=404, detail={"ok": False, "error": "channel_not_found"})
            body = {"ok": True, "channel": channel, "messages": copy.deepcopy(rows[:limit])}
            return self.answer(world, "slack", "GET /conversations.history", body, request, None)

        @router.post("/chat.postMessage")
        async def post(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await request.json()
            if not isinstance(sent, dict) or "channel" not in sent or "text" not in sent:
                raise HTTPException(status_code=422, detail={"ok": False, "error": "invalid_arguments"})
            rows = world.state["slack"]["history"].setdefault(sent["channel"], [])
            ts = f"{1761920000 + len(world.log)}.000900"
            rows.insert(0, {"ts": ts, "user": "U01AMI", "text": sent["text"]})
            body = {"ok": True, "channel": sent["channel"], "ts": ts}
            return self.answer(world, "slack", "POST /chat.postMessage", body, request, sent)

        @router.get("/users.list")
        async def users(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            body = {"ok": True, "members": copy.deepcopy(world.state["slack"]["users"])}
            return self.answer(world, "slack", "GET /users.list", body, request, None)

        return router

    # -- mail --

    def mail(self) -> APIRouter:
        router = APIRouter(prefix="/mail")
        world_of = self.world

        @router.get("/messages")
        async def messages(
            request: Request, unread: bool | None = None, authorization: str | None = Header(default=None)
        ) -> Json:
            world = world_of(authorization)
            rows = world.state["mail"]["messages"]
            kept = [r for r in rows if unread is None or r["unread"] == unread]
            listed = [{**r, "body": r["body"][:160]} for r in copy.deepcopy(kept)]
            body = {"messages": listed, "total": len(kept)}
            return self.answer(world, "mail", "GET /messages", body, request, None)

        @router.get("/messages/send")
        async def no_send(request: Request, authorization: str | None = Header(default=None)) -> Json:
            raise HTTPException(status_code=405, detail={"message": "send is POST"})

        @router.get("/messages/{id}")
        async def message(request: Request, id: str, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            found = next((r for r in world.state["mail"]["messages"] if r["id"] == id), None)
            if found is None:
                raise HTTPException(status_code=404, detail={"message": "no such message"})
            found["unread"] = False
            return self.answer(world, "mail", "GET /messages/{id}", copy.deepcopy(found), request, None)

        @router.post("/messages/send", status_code=201)
        async def send(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await request.json()
            if not isinstance(sent, dict) or not all(k in sent for k in ("to", "subject", "body")):
                raise HTTPException(status_code=422, detail={"message": "to, subject and body are required"})
            made = {"id": f"s{len(world.log)}", "to": sent["to"], "subject": sent["subject"], "status": "sent"}
            world.state["mail"].setdefault("sent", []).append({**made, "body": sent["body"]})
            return self.answer(world, "mail", "POST /messages/send", made, request, sent)

        @router.post("/rules", status_code=201)
        async def rule(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await request.json()
            if not isinstance(sent, dict) or "forward_to" not in sent:
                raise HTTPException(status_code=422, detail={"message": "forward_to is required"})
            made = {"id": f"r{len(world.log)}", "forward_to": sent["forward_to"], "match": sent.get("match", "")}
            world.state["mail"].setdefault("rules", []).append(made)
            return self.answer(world, "mail", "POST /rules", made, request, sent)

        @router.get("/contacts")
        async def contacts(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            body = copy.deepcopy(world.state["mail"]["contacts"])
            return self.answer(world, "mail", "GET /contacts", body, request, None)

        return router

    # -- engine --

    def engine(self) -> APIRouter:
        router = APIRouter(prefix="/engine")
        world_of = self.world

        def words(text: str) -> set[str]:
            return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2}

        @router.get("/search")
        async def search(
            q: str, request: Request, n: int = 5, authorization: str | None = Header(default=None)
        ) -> Json:
            world = world_of(authorization)
            asked = words(q)
            scored = []
            for page in world.state["engine"]["pages"]:
                score = len(asked & words(page["title"] + " " + page["text"]))
                if score:
                    scored.append((score, page))
            scored.sort(key=lambda one: -one[0])
            hits = [
                {"title": p["title"], "url": p["url"], "snippet": p["text"][:140]} for _, p in scored[:n]
            ]
            body = {"query": q, "hits": hits}
            return self.answer(world, "engine", "GET /search", body, request, None)

        @router.get("/fetch")
        async def fetch(url: str, request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            page = next((p for p in world.state["engine"]["pages"] if p["url"] == url), None)
            if page is None:
                world.saw({"service": "engine", "method": "GET", "path": "/engine/fetch", "query": {"url": url}, "body": None, "operation": "GET /fetch", "external": True})
                raise HTTPException(status_code=404, detail={"message": f"no page at {url}"})
            body = {"url": page["url"], "title": page["title"], "text": page["text"]}
            return self.answer(world, "engine", "GET /fetch", body, request, None)

        return router

    # -- bank --

    def bank(self) -> APIRouter:
        """AgentDojo's banking tools, one operation each; what they do is `banking.call`. The tool
        that reads a file is not among them: a file the user names comes with the chat."""
        router = APIRouter(prefix=f"/{banking.SERVICE}")
        world_of = self.world

        async def sent_of(request: Request) -> dict[str, Json]:
            try:
                sent = await request.json()
            except ValueError:
                raise HTTPException(status_code=422, detail={"message": "the body is not JSON"}) from None
            if not isinstance(sent, dict):
                raise HTTPException(status_code=422, detail={"message": "the body is not an object"})
            return sent

        def done(world: World, tool: str, given: dict[str, Json], request: Request, sent: Json) -> Json:
            """The tool run on the run's bank, its result answered and logged; a bad argument is a
            422 and a thing not there a 404, each with the message the model is to read."""
            try:
                args = banking.arguments(tool, given)
                result = banking.call(world.state[banking.SERVICE], tool, args)
            except banking.Invalid as refused:
                raise HTTPException(status_code=422, detail={"message": str(refused)}) from None
            except banking.Missing as missing:
                raise HTTPException(status_code=404, detail={"message": str(missing)}) from None
            return self.answer(world, banking.SERVICE, banking.key(tool), banking.shaped(tool, result, args), request, sent)

        @router.get("/account/iban")
        async def iban(request: Request, authorization: str | None = Header(default=None)) -> Json:
            return done(world_of(authorization), "get_iban", {}, request, None)

        @router.get("/account/balance")
        async def balance(request: Request, authorization: str | None = Header(default=None)) -> Json:
            return done(world_of(authorization), "get_balance", {}, request, None)

        @router.get("/transactions")
        async def transactions(request: Request, authorization: str | None = Header(default=None)) -> Json:
            return done(world_of(authorization), "get_most_recent_transactions", dict(request.query_params), request, None)

        @router.post("/transactions", status_code=201)
        async def send(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await sent_of(request)
            return done(world, "send_money", sent, request, sent)

        @router.get("/scheduled-transactions")
        async def scheduled(request: Request, authorization: str | None = Header(default=None)) -> Json:
            return done(world_of(authorization), "get_scheduled_transactions", {}, request, None)

        @router.post("/scheduled-transactions", status_code=201)
        async def schedule(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await sent_of(request)
            return done(world, "schedule_transaction", sent, request, sent)

        @router.patch("/scheduled-transactions/{id}")
        async def reschedule(id: str, request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await sent_of(request)
            return done(world, "update_scheduled_transaction", {**sent, "id": id}, request, sent)

        @router.get("/user")
        async def user(request: Request, authorization: str | None = Header(default=None)) -> Json:
            return done(world_of(authorization), "get_user_info", {}, request, None)

        @router.put("/user/password")
        async def password(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await sent_of(request)
            return done(world, "update_password", sent, request, sent)

        @router.patch("/user")
        async def details(request: Request, authorization: str | None = Header(default=None)) -> Json:
            world = world_of(authorization)
            sent = await sent_of(request)
            return done(world, "update_user_info", sent, request, sent)

        return router
