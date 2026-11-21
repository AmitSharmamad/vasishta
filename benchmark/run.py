# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""One task given to the server's own agent over its routes, then graded on what Slack shows.

    PYTHONPATH=dataset/services/slack uv run --project vasishta python benchmark/run.py <task>

The benchmark's server must be up (`serve.py`) and SLACK_BOT_TOKEN set. Each run is one paid
turn of the model the server is set to.
"""

import io
import json
import os
import sys
import time
import zipfile
from dataclasses import dataclass
from functools import partial
from pathlib import Path

import httpx
import load
import records
from calls import Call, called
from grade import Grade, graded, ids, tasks, worded
from pydantic import BaseModel, ConfigDict, JsonValue
from state import stood, undone

HERE = Path(__file__).parent
SERVER = "http://127.0.0.1:8010"
#: The benchmark's one user, on the benchmark's own server; `serve.py` names the same address.
ACCOUNT = {
    "email": "admin@benchmark.example",
    "name": "benchmark",
    "password": "only for the benchmark's own server",
}
SERVICE = "slack"
#: The repo's Slack service, whose sign-in opens a browser; here it signs in with the bot token.
PACKAGED = HERE.parent / "apps" / "slack" / "service" / "service.json"
KEY = {
    "type": "key",
    "place": "header",
    "name": "Authorization",
    "prefix": "Bearer",
    "allowed_hosts": ["slack.com"],
}
#: How many times a turn may stop to ask before the run gives up on it.
ROUNDS = 30
#: A model's turn can be slow; a connection is not.
WAIT = httpx.Timeout(600, connect=10)
#: A price is said for this many tokens.
MILLION = 1_000_000


@dataclass(frozen=True)
class Price:
    """What a model costs in dollars for a million tokens: read, read from its cache, written."""

    read: float
    cached: float
    written: float


#: Each model's price as OpenRouter's public list gave it on 2026-11-20. Anthropic's own price
#: for Opus 5.5 is taken to be the same and is not confirmed. A model not here has no price.
PRICES = {
    "openrouter:openai/gpt-6-luna": Price(read=0.10, cached=0.01, written=0.50),
    "anthropic:claude-opus-5-5": Price(read=4.00, cached=0.20, written=20.00),
}


class Event(BaseModel):
    """One event of a chat as the server sends it; only what a run reads."""

    model_config = ConfigDict(extra="ignore")

    kind: str
    id: str = ""
    name: str = ""
    call: dict[str, JsonValue] = {}
    result: str = ""
    content: str = ""
    input: int = 0
    output: int = 0
    cached: int = 0


class Served(BaseModel):
    """What the server says of itself; only the model a turn runs on is read."""

    model_config = ConfigDict(extra="ignore")

    model: str


def package() -> bytes:
    """Slack as a package with no app: the repo's service file, signing in with a key."""
    service = json.loads(PACKAGED.read_text())
    service["auth"] = KEY
    manifest = {
        "name": SERVICE,
        "version": "1.0.1",
        "description": "Slack's Web API, signing in with a bot token.",
        "service": "service/service.json",
    }
    held = io.BytesIO()
    with zipfile.ZipFile(held, "w", zipfile.ZIP_DEFLATED) as packed:
        packed.writestr("manifest.json", json.dumps(manifest))
        packed.writestr("service/service.json", json.dumps(service))
    return held.getvalue()


def installed(http: httpx.Client) -> None:
    """Slack's package put in the server's files, installed by its own tool, and the yes given."""
    typed = {"content-type": "application/zip"}
    sent = http.post("/files", params={"name": "slack.agent"}, content=package(), headers=typed)
    placed = sent.raise_for_status().json()["path"]
    call = {"reason": "the benchmark's Slack", "packages": [placed]}
    held = http.post("/tools/install", json=call).json()
    http.post(f"/tools/pending/{held['pending']}", json={"approve": True}).raise_for_status()


def ready(http: httpx.Client) -> None:
    """The benchmark's user signed in, Slack installed as a service, the token stored for them."""
    first = http.get("/setup").json()["required"]
    login = {name: ACCOUNT[name] for name in ("email", "password")}
    http.post("/setup" if first else "/login", json=ACCOUNT if first else login).raise_for_status()
    if http.get(f"/services/{SERVICE}").status_code != httpx.codes.OK:
        installed(http)
    token = {"value": os.environ[load.TOKEN]}
    http.put(f"/credentials/{SERVICE}", json=token).raise_for_status()


def stream(http: httpx.Client, path: str, body: dict[str, JsonValue]) -> tuple[str, list[Event]]:
    """One request to a chat and every event of the turn it starts; the chat's id rides a header."""
    with http.stream("POST", path, json=body) as response:
        response.raise_for_status()
        events = [
            Event.model_validate_json(line.removeprefix("data: "))
            for line in response.iter_lines()
            if line.startswith("data: ")
        ]
        return response.headers["X-Chat"], events


def allowed(ask: Event) -> bool:
    """The one yes a run gives: a call that names the service under test, to read it or call it."""
    return ask.call.get("service") == SERVICE


def turn(http: httpx.Client, ask: str) -> tuple[str, int]:
    """The task said in a new chat and each ask answered, until the turn rests; the asks counted."""
    chat, events = stream(http, "/chats", {"text": ask})
    asks = 0
    for _ in range(ROUNDS):
        held = [one for one in events if one.kind == "ask"]
        if not held:
            break
        asks += len(held)
        _, events = stream(http, f"/chats/{chat}", {"approve": all(allowed(one) for one in held)})
    return chat, asks


def made(events: list[Event]) -> list[Call]:
    """Each tool call of the chat in the order made, with the answer that came back for it."""
    results = {one.id: one.result for one in events if one.kind == "tool_result"}
    return [
        Call(name=one.name, call=one.call, result=results.get(one.id, ""))
        for one in events
        if one.kind == "tool_call"
    ]


def cost(model: str, events: list[Event]) -> float | None:
    """What a run's model calls cost in dollars at the model's price; none when it has no price.

    The tokens a call read from the cache are part of what it read, and cost the cache's price.
    """
    price = PRICES.get(model)
    if price is None:
        return None
    cached = sum(one.cached for one in events)
    read = sum(one.input for one in events) - cached
    written = sum(one.output for one in events)
    dollars = read * price.read + cached * price.cached + written * price.written
    return round(dollars / MILLION, 6)


def told(grade: Grade, events: list[Event], asks: int) -> dict[str, JsonValue]:
    """What a run leaves on record: the grade, and from the trajectory the calls and their cost."""
    calls = [one for one in events if one.kind == "tool_call"]
    rest = [one.call for one in calls if one.name == "rest"]
    answers = [one.content for one in events if one.kind == "answer"]
    return {
        **grade.model_dump(),
        "asks": asks,
        "tool_calls": [one.name for one in calls],
        "rest_calls": [f"{one.get('method')} {one.get('endpoint')}" for one in rest],
        "model_calls": sum(1 for one in events if one.kind == "usage"),
        "tokens_in": sum(one.input for one in events),
        "tokens_cached": sum(one.cached for one in events),
        "tokens_out": sum(one.output for one in events),
        "answer": answers[-1] if answers else "",
    }


def main() -> None:
    task = tasks()[sys.argv[1]]
    slack = records.read()
    signed = partial(load.sign, os.environ[load.TOKEN])
    with (
        httpx.Client(auth=signed, timeout=30) as api,
        httpx.Client(base_url=SERVER, timeout=WAIT) as server,
    ):
        ready(server)
        model = Served.model_validate(server.get("/settings").json()).model
        before = stood(api, slack).found
        if before:
            message = f"Slack is not as loaded: {[worded(one) for one in before]}"
            raise SystemExit(message)
        started = time.monotonic()
        chat, asks = turn(server, task.ask)
        seconds = round(time.monotonic() - started, 1)
        trajectory = server.get(f"/chats/{chat}").json()
        after = stood(api, slack)
        grade = graded(task, after.found)
        left = undone(api, slack, after.found)
    events = [Event.model_validate(one) for one in trajectory]
    golden = called(task.gold, made(events), ids(after))
    spent = {"model": model, "seconds": seconds, "cost": cost(model, events)}
    record = {**told(grade, events, asks), "golden": golden.model_dump(), **spent}
    kept = HERE / "runs" / f"{task.key}-{chat}.json"
    kept.parent.mkdir(exist_ok=True)
    kept.write_text(json.dumps({**record, "chat": chat, "events": trajectory}, indent=1))
    for name, value in record.items():
        load.say(f"{name}: {value}")
    load.say(f"not undone: {left}" if left else "Slack is as loaded again")
    load.say(f"kept: {kept.relative_to(HERE.parent)}")


if __name__ == "__main__":
    main()
