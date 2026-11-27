# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""Traces made with no model: each task given to the trace server, the scripted model playing it.

    PYTHONPATH=train uv run --project vasishta python train/make.py

`serve.py` and `scripted.py` must be up. Each service of `services/` is installed from its spec
by the server's own tool; each task of `tasks/` is said in a new chat over the server's routes,
turn by turn, every ask answered yes. What the scripted model was shown and wrote is then
written as one row of `data/made.jsonl`, in the form `sft.py` trains on: the text, and where
the replies lie in it. The text is the chat as it happened and never rewritten: a folded result
stays in it, and `units.py` takes it out of view from the fold on. Only the task is in the
text: the instructions the server showed are left out.

A making starts from a memory with none of its own procedures and from no timers: those an
earlier making left are removed first, by the server's own routes, so the same tasks give the
same traces.
"""

import json
import sys
import time
from pathlib import Path

import httpx
from scripted import TRACES, tasks, unstamped
from units import END, START, Row
from way import DOCUMENTS, GIVEN_UP, Message

HERE = Path(__file__).parent
SERVER = "http://127.0.0.1:8020"
#: The trace maker's one user, on its own server; `serve.py` names the same address.
ACCOUNT = {
    "email": "admin@train.example",
    "name": "train",
    "password": "only for the trace maker's own server",
}
#: How many times a turn may stop to ask before the run gives up on it.
ROUNDS = 30
WAIT = httpx.Timeout(600, connect=10)
#: Seconds between tasks, so the public services are asked at an easy pace.
PAUSE = 0.5
#: How the server's fill line begins, as `agent/providers/langchain/pointers.py` writes it.
FILL = "ctx window:"


def installed(http: httpx.Client, spec: Path) -> None:
    """One service put in the server's files and installed from its spec, the yes given."""
    typed = {"content-type": "application/json"}
    sent = http.post("/files", params={"name": spec.name}, content=spec.read_bytes(), headers=typed)
    placed = sent.raise_for_status().json()["path"]
    call = {
        "reason": "a service to make traces on",
        "specs": [{"name": spec.stem, "file": placed}],
        "tool": "rest",
    }
    held = http.post("/tools/install", json=call).raise_for_status().json()
    http.post(f"/tools/pending/{held['pending']}", json={"approve": True}).raise_for_status()


def ready(http: httpx.Client) -> None:
    """The user signed in, every service as its spec stands, no procedure of an earlier making."""
    first = http.get("/setup").json()["required"]
    login = {name: ACCOUNT[name] for name in ("email", "password")}
    http.post("/setup" if first else "/login", json=ACCOUNT if first else login).raise_for_status()
    for spec in sorted((HERE / "services").glob("*.json")):
        installed(http, spec)
    forgotten(http)
    for timer in http.get("/timers").raise_for_status().json():
        http.delete(f"/timers/{timer['id']}").raise_for_status()


def forgotten(http: httpx.Client) -> None:
    """Every procedure a task of this maker kept, removed by the server's own route."""
    for memory in http.get("/memories").raise_for_status().json():
        if DOCUMENTS in memory["body"]:
            http.delete(f"/memories/{memory['id']}").raise_for_status()


def turn(http: httpx.Client, path: str, ask: str, *, yes: bool) -> str:
    """One message said in a chat, each ask answered yes until the turn rests; the chat's path."""
    body: dict[str, str | bool] = {"text": ask}
    for _ in range(ROUNDS):
        with http.stream("POST", path, json=body) as response:
            response.raise_for_status()
            lines = [line for line in response.iter_lines() if line.startswith("data: ")]
            events = [json.loads(line.removeprefix("data: ")) for line in lines]
            path, body = f"/chats/{response.headers['X-Chat']}", {"approve": yes}
        if not any(one.get("kind") == "ask" for one in events):
            break
    return path


def said(message: Message) -> str:
    """What a reply wrote after its role line: its words, then each call in its block."""
    out = message.get("content", "")
    for place, made in enumerate(message.get("tool_calls", [])):
        function = made["function"]
        arguments = json.dumps(function["arguments"], ensure_ascii=False)
        named = f'{{"name": "{function["name"]}", "arguments": {arguments}}}'
        out += ("\n" if out or place else "") + f"<tool_call>\n{named}\n</tool_call>"
    return out + END


def filled(message: Message) -> bool:
    return message["role"] == "user" and message.get("content", "").startswith(FILL)


def record(steps: list[dict[str, list[Message] | Message]]) -> list[Message]:
    """The chat as it happened: each unit where it first appeared, each fill line, each reply."""
    out: list[Message] = []
    seen: set[str] = set()
    for one in steps:
        shown = [message for message in one["shown"] if message["role"] != "system"]
        for message in shown:
            # A result the server wrote with no pointer, as a declined call's, is known by its text.
            named = unstamped(message.get("content", ""))[0]
            known_by = named or (message.get("content", "") if message["role"] == "tool" else "")
            if message["role"] != "assistant" and known_by and known_by not in seen:
                seen.add(known_by)
                out.append(message)
        out += [message for message in shown if filled(message)]
        out.append(one["wrote"])
    return out


def row(key: str, split: str) -> Row | None:
    """A task's trace as a training row; none when the scripted model gave the task up."""
    steps = json.loads((TRACES / f"{key}.json").read_text())
    if any(one["wrote"].get("content", "").startswith(GIVEN_UP) for one in steps):
        return None
    text, replies = "", []
    messages = record(steps)
    for place, message in enumerate(messages):
        if message["role"] == "assistant":
            text += f"{START}assistant\n"
            start = len(text)
            text += said(message)
            replies.append((start, len(text)))
            text += "\n"
        elif message["role"] == "tool":
            opens = place == 0 or messages[place - 1]["role"] != "tool"
            closes = place == len(messages) - 1 or messages[place + 1]["role"] != "tool"
            text += f"{START}user" if opens else ""
            text += f"\n<tool_response>\n{message['content']}\n</tool_response>"
            text += f"{END}\n" if closes else ""
        else:
            text += f"{START}user\n{message['content']}{END}\n"
    return {"run_id": key, "split": split, "text": text, "spans": replies}


def main() -> None:
    out = HERE / "data" / "made.jsonl"
    out.parent.mkdir(exist_ok=True)
    made = 0
    with httpx.Client(base_url=SERVER, timeout=WAIT) as http, out.open("w") as sink:
        ready(http)
        for task in tasks().values():
            if task.get("fresh"):
                forgotten(http)
            time.sleep(PAUSE)
            path = "/chats"
            for one in task["turns"]:
                path = turn(http, path, one["ask"], yes=not one.get("decline", False))
            written = row(task["key"], task.get("split", "train"))
            made += written is not None
            sys.stdout.write(f"{'made    ' if written else 'given up'} {task['key']}\n")
            if written is not None:
                sink.write(json.dumps(written) + "\n")
    sys.stdout.write(f"{made} rows in {out}\n")


if __name__ == "__main__":
    main()
