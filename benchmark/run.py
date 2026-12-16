# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""One task given to the server's own agent over its routes, and the run kept as one record.

    GITHUB_KEY=... uv run --project vasishta python benchmark/run.py <task> [model]

The benchmark's server must be up (`serve.py`). Each run is a paid turn of the model, by a user
made for that run alone. Every call the server holds for a yes is answered no, so a run changes
nothing, but for a task on the test apps: it is answered yes, and what the apps and the server
hold after it is kept. No service and no task is named here.
"""

import base64
import io
import json
import os
import secrets
import sys
import time
import zipfile
from contextlib import closing
from pathlib import Path

import httpx
from pydantic import BaseModel, ConfigDict, JsonValue
from shapes import TASKS, Change, Event, Step, Task, left
from world import changes, happen, reads, ready, signed, state, tool, without

HERE = Path(__file__).parent
SERVER = "http://127.0.0.1:8010"
#: The benchmark server's first user, who adds each run's own; `serve.py` names the same address.
ADMIN = {
    "username": "admin@benchmark.example",
    "name": "benchmark",
    "password": "only for the benchmark's own server",
}
#: The repo's built packages, and the list that names each one's file.
PACKAGES = HERE.parent / "apps" / "dist"
#: The shell variable that holds a service's key: GITHUB_KEY for github.
KEY = "{}_KEY"
#: Where the server keeps the agent's files, as a call names one of them.
MOUNT = "/files/"
#: Where a task writes the path of what it is handed, in its ask.
GIVEN = "{given}"
#: What the server is told an uploaded file is, by its suffix; a folder goes up as one zip.
TYPES = {".json": "application/json", ".yaml": "application/yaml", ".agent": "application/zip"}
#: How many times a turn may stop to ask before the run gives up on it.
ROUNDS = 30
#: How many seconds a chat has to begin a turn on what happened; an event told twice, or falsely,
#: begins none. It is the most the server waits.
BEGINS = 25
#: A model's turn can be slow; a connection is not.
WAIT = httpx.Timeout(600, connect=10)


class Told(BaseModel):
    """One event of a turn as the server streams it; only what a run acts on."""

    model_config = ConfigDict(extra="ignore")

    kind: str
    name: str = ""
    call: dict[str, JsonValue] = {}
    #: Why a turn stopped; an event that only reports progress carries none.
    message: str | None = None


def admin() -> httpx.Client:
    """The benchmark's first user, signed in; signed up when the server has no user yet."""
    http = httpx.Client(base_url=SERVER, timeout=WAIT)
    first: bool = http.get("/setup").json()["required"]
    login = {name: ADMIN[name] for name in ("username", "password")}
    http.post("/setup" if first else "/login", json=ADMIN if first else login).raise_for_status()
    return http


def installed(http: httpx.Client, service: str) -> None:
    """The service's built package put in the server's files and installed, when it is not yet."""
    if http.get(f"/services/{service}").status_code == httpx.codes.OK:
        return
    listed = json.loads((PACKAGES / "catalog.json").read_text())["packages"]
    file = next(one["file"] for one in listed if one["name"] == service)
    packed = (PACKAGES / file).read_bytes()
    typed = {"content-type": "application/zip"}
    sent = http.post("/files", params={"name": file}, content=packed, headers=typed)
    call = {
        "reason": "the benchmark's own set-up",
        "packages": [sent.raise_for_status().json()["path"]],
    }
    held = http.post("/tools/install", json=call).json()
    http.post(f"/tools/pending/{held['pending']}", json={"approve": True}).raise_for_status()


def pinned(http: httpx.Client, service: str) -> None:
    """The service made the one the web tool calls through, by the web tool's own pin."""
    call = {"reason": "the benchmark's own set-up", "pin": True, "service": service}
    held = http.post("/tools/web", json=call).json()
    http.post(f"/tools/pending/{held['pending']}", json={"approve": True}).raise_for_status()


def fresh(owner: httpx.Client, services: list[str]) -> httpx.Client:
    """A user made for this run alone, signed in, with each service's key stored for them."""
    account = {**ADMIN, "username": f"run-{secrets.token_hex(6)}", "name": "run"}
    owner.post("/users", json=account).raise_for_status()
    http = httpx.Client(base_url=SERVER, timeout=WAIT)
    login = {name: account[name] for name in ("username", "password")}
    http.post("/login", json=login).raise_for_status()
    for service in services:
        name = KEY.format(service.upper())
        if name not in os.environ:
            message = f"set {name} in the shell: the key the agent signs in to {service} with"
            raise SystemExit(message)
        http.put(f"/credentials/{service}", json={"value": os.environ[name]}).raise_for_status()
    return http


def zipped(folder: Path) -> bytes:
    """A folder as one zip, each file under the folder's own name."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(one for one in folder.rglob("*") if one.is_file()):
            archive.write(file, file.relative_to(folder.parent))
    return buffer.getvalue()


def handed(http: httpx.Client, given: str) -> str:
    """What a task hands the agent, put in the server's files; the path the server gave it."""
    source = HERE / given
    name = f"{source.name}.zip" if source.is_dir() else source.name
    packed = zipped(source) if source.is_dir() else source.read_bytes()
    typed = {"content-type": TYPES.get(source.suffix, "application/zip")}
    sent = http.post("/files", params={"name": name}, content=packed, headers=typed)
    path: str = sent.raise_for_status().json()["path"]
    return path


def told(response: httpx.Response) -> list[Told]:
    """Every event of the turn a response streams, to the turn's end."""
    return [
        Told.model_validate_json(line.removeprefix("data: "))
        for line in response.iter_lines()
        if line.startswith("data: ")
    ]


def stream(http: httpx.Client, path: str, body: dict[str, JsonValue]) -> tuple[str, list[Told]]:
    """One request to a chat and every event of the turn it starts; the chat's id rides a header."""
    with http.stream("POST", path, json=body) as response:
        response.raise_for_status()
        return response.headers["X-Chat"], told(response)


def woken(http: httpx.Client, chat: str) -> list[Told]:
    """Every event of the turn the chat begins by itself; none when it begins none in time."""
    path = f"/chats/{chat}/turn"
    with http.stream("GET", path, params={"wait": BEGINS}) as response:
        if response.status_code == httpx.codes.CONFLICT:
            return []
        response.raise_for_status()
        return told(response)


def rested(http: httpx.Client, chat: str, events: list[Told], *, yes: bool) -> list[Step]:
    """Each ask of a turn answered the one way, until the turn rests; every call that was held."""
    held: list[Step] = []
    for _ in range(ROUNDS):
        failed = [one.message for one in events if one.kind in ("error", "signin")]
        if failed:
            message = f"the turn stopped: {failed[0]}"
            raise SystemExit(message)
        asks = [Step(tool=one.name, call=one.call) for one in events if one.kind == "ask"]
        if not asks:
            break
        held += asks
        _, events = stream(http, f"/chats/{chat}", {"approve": yes})
    return held


def after(
    http: httpx.Client, chat: str, task: Task
) -> tuple[list[Step], list[dict[str, list[Change]]]]:
    """What the task has happen, each waited for; the calls held, and the changes it made itself."""
    held, own = [], []
    for one in task.happens:
        was = changes(task.apps)
        happen(one)
        own.append(without(changes(task.apps), was))
        held += rested(http, chat, woken(http, chat), yes=True)
    return held, own


def documents(http: httpx.Client, services: list[str]) -> dict[str, dict[str, str]]:
    """Each document id of these services with the service and key it names, as of this run."""
    return {
        one["id"]: {"service": service, "key": one["key"]}
        for service in services
        for one in http.get(f"/services/{service}/documents").raise_for_status().json()
    }


def paths(value: JsonValue) -> list[str]:
    """Every file path inside a call's fields, however deep."""
    if isinstance(value, dict):
        return [path for one in value.values() for path in paths(one)]
    if isinstance(value, list):
        return [path for one in value for path in paths(one)]
    return [value] if isinstance(value, str) and value.startswith(MOUNT) else []


def files(http: httpx.Client, held: list[Step], events: list[Event]) -> dict[str, str]:
    """Each file a held call names or the sandbox left, as base64; one not there is left out."""
    named = sorted({path for one in held for path in paths(one.call)} | set(left(events)))
    answers = {path: http.get(path) for path in named}
    return {
        path: base64.b64encode(answer.content).decode()
        for path, answer in answers.items()
        if answer.status_code == httpx.codes.OK
    }


def run(owner: httpx.Client, task: Task, model: str | None) -> dict[str, JsonValue]:
    """One task from its set-up to its record."""
    engine = [task.engine] if task.engine else []
    services = sorted(({doc.service for doc in task.docs} | set(engine)) - set(task.apps))
    for service in services:
        installed(owner, service)
    for service in engine:
        pinned(owner, service)
    if task.apps:
        ready(owner, task.apps)
    with closing(fresh(owner, services)) as user:
        for name in task.apps:
            signed(user, name)
        for step in task.setup:
            tool(user, step)
        updated = task.updated.name if task.updated else None
        was, before = changes(task.apps), state(user, updated)
        path = handed(user, task.given) if task.given else ""
        said: dict[str, JsonValue] = {"text": task.ask.replace(GIVEN, path)}
        said |= {"model": model} if model else {}
        started = time.monotonic()
        # The documents are named before the turn: a task may remove a service, or its operations.
        named = documents(user, services + task.apps)
        chat, events = stream(user, "/chats", said)
        held = rested(user, chat, events, yes=bool(task.apps))
        more, own = after(user, chat, task)
        seconds = round(time.monotonic() - started, 1)
        kept = user.get(f"/chats/{chat}").raise_for_status().json()
        there = without(changes(task.apps), was, *own)
        return {
            "task": task.id,
            "chat": chat,
            "model": model or user.get("/settings").json()["model"],
            "seconds": seconds,
            "held": [one.model_dump() for one in held + more],
            "documents": dict(named),
            "files": dict(files(user, held + more, [Event.model_validate(one) for one in kept])),
            "reads": [one.model_dump() for one in reads(task.apps)],
            "changes": {name: [one.model_dump() for one in made] for name, made in there.items()},
            "before": before.model_dump(),
            "after": state(user, updated).model_dump(),
            "events": kept,
        }


def main() -> None:
    lines = TASKS.read_text().splitlines()
    task = {one.id: one for one in map(Task.model_validate_json, lines)}[sys.argv[1]]
    with closing(admin()) as owner:
        record = run(owner, task, sys.argv[2] if sys.argv[2:] else None)
    kept = HERE / "runs" / f"{task.id}-{record['chat']}.json"
    kept.parent.mkdir(exist_ok=True)
    kept.write_text(json.dumps(record, indent=1))
    sys.stdout.write(f"kept: {kept.relative_to(HERE.parent)}\n")


if __name__ == "__main__":
    main()
