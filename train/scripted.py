# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""A scripted model the real server talks to as it talks to Ollama, to make traces with no model.

    uv run --project vasishta python train/scripted.py

It holds the tasks of `tasks/*.jsonl` and answers each model call by the one way of working in
`way.py`, whatever the service. Every pointer and every result is the server's own. Since a fold
takes units out of what the server shows, it keeps each chat's whole record itself. What it was
shown and what it wrote back is kept per task under `world/traces/`, one step a call.
"""

import json
import sys
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import PlainTextResponse
from way import GIVEN_UP, Done, Message, Now, Task, said, step

HERE = Path(__file__).parent
TRACES = HERE / "world" / "traces"
PORT = 8021
#: About how many characters a token of this text takes, to say how full the window is.
CHARS_A_TOKEN = 3.5


def tasks() -> dict[str, Task]:
    """Every task of the task files, by the words of its first ask."""
    found: dict[str, Task] = {}
    for file in sorted((HERE / "tasks").glob("*.jsonl")):
        for line in file.read_text().splitlines():
            task: Task = json.loads(line)
            found[task["turns"][0]["ask"]] = task
    return found


def unstamped(content: str) -> tuple[str, str]:
    """A message's pointer, as its first line shows it in brackets, and the text under it."""
    first, _, rest = content.partition("\n")
    return (first[1:-1], rest) if first.startswith("[") and first.endswith("]") else ("", content)


def viewed(messages: list[Message]) -> tuple[list[tuple[str, str]], list[Done]]:
    """Each turn's user message as pointer and words, and the calls in view with their results."""
    users: list[tuple[str, str]] = []
    calls = []
    results = []
    for one in messages:
        pointer, text = unstamped(one.get("content", ""))
        if one["role"] == "user" and pointer:
            users.append((pointer, text))
        elif one["role"] == "assistant":
            calls += [call["function"] for call in one.get("tool_calls", [])]
        elif one["role"] == "tool":
            results.append((pointer, text, len(users) - 1))
    made = zip(calls, results, strict=False)
    return users, [Done(str(c["name"]), dict(c["arguments"]), *result) for c, result in made]


Records = dict[str, list[Done]]


def reply(messages: list[Message], held: dict[str, Task], records: Records) -> Message:
    """What the scripted model writes for this view; an ask with no task says so."""
    users, view = viewed(messages)
    task = held.get(users[0][1])
    if task is None:
        return said(f"{GIVEN_UP}: no task holds this ask")
    record = records.setdefault(users[0][0], [])
    known = {one.pointer or one.body for one in record}
    record += [one for one in view if (one.pointer or one.body) not in known]
    wrote = step(Now(task, len(users) - 1, [pointer for pointer, _ in users], record, view))
    trace = TRACES / f"{task['key']}.json"
    began = len(users) == 1 and not view
    steps = [] if began or not trace.exists() else json.loads(trace.read_text())
    trace.write_text(json.dumps([*steps, {"shown": messages, "wrote": wrote}]))
    return wrote


async def chat(request: Request) -> PlainTextResponse:
    """One model call in Ollama's form: the whole reply as the stream's one, last line."""
    asked = await request.json()
    state = request.app.state
    wrote = reply(asked["messages"], state.tasks, state.records)
    # The instructions are not counted: the model these traces train reads only the task.
    seen = [one for one in asked["messages"] if one["role"] != "system"]
    line = {
        "model": asked["model"],
        "message": wrote,
        "done": True,
        "done_reason": "stop",
        "prompt_eval_count": int(sum(len(json.dumps(one)) for one in seen) / CHARS_A_TOKEN),
        "eval_count": int(len(json.dumps(wrote)) / CHARS_A_TOKEN),
    }
    return PlainTextResponse(json.dumps(line) + "\n", media_type="application/x-ndjson")


def application() -> FastAPI:
    """The one route the server calls, with the tasks read once and no chat known yet."""
    app = FastAPI()
    app.state.tasks = tasks()
    app.state.records = {}
    app.add_api_route("/api/chat", chat, methods=["POST"])
    TRACES.mkdir(parents=True, exist_ok=True)
    return app


if __name__ == "__main__":
    sys.exit(uvicorn.run(application(), host="127.0.0.1", port=PORT, log_level="warning"))
