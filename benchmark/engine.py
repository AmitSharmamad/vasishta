# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""The web engine made to read afresh every address an install task's runs can meet.

    TINYFISH_KEY=... uv run --project vasishta python benchmark/engine.py

The agent reads the web through the engine, and the engine keeps its own copy of each address:
an older copy makes a right run lose marks. For each task that has an address, the engine is
asked to read again that address and every address the kept runs of the task read through it.
Run it before a run. What the benchmark knows of the web engine is in this file alone.
"""

import os
import sys
from itertools import batched
from pathlib import Path

import httpx
from pydantic import JsonValue
from shapes import TASKS, Record, Task, lined

HERE = Path(__file__).parent
#: The tool that reads the web, and the engine's operation that reads pages.
WEB, READS = "web", "/v1/fetch"
#: Where that operation is called, and the header its key goes in.
FETCH, HEADER = "https://agent.tinyfish.ai/v1/fetch", "X-API-Key"
#: The shell variable that holds the engine's key: TINYFISH_KEY for tinyfish.
KEY = "{}_KEY"
#: How many addresses the engine takes in one call.
MOST = 10
#: A copy of age zero is never served: the engine reads the address again.
AFRESH = 0
#: A page can be slow to come; a connection is not.
WAIT = httpx.Timeout(240, connect=10)


def say(line: str) -> None:
    sys.stdout.write(line + "\n")


def listed(call: dict[str, JsonValue]) -> list[str]:
    """The addresses one call of the web tool has the engine read; none for another operation."""
    body = call.get("body")
    urls = body.get("urls") if call.get("endpoint") == READS and isinstance(body, dict) else None
    return [one for one in urls if isinstance(one, str)] if isinstance(urls, list) else []


def met(task: Task, address: str) -> list[str]:
    """The task's own address, then every address its kept runs read through the engine."""
    kept = [Record.model_validate_json(path.read_text()) for path in (HERE / "runs").glob("*.json")]
    calls = [one for run in kept if run.task == task.id for one in lined(run.events)]
    read = [url for one in calls if one.name == WEB for url in listed(one.call)]
    return [address, *sorted(set(read) - {address})]


def afresh(http: httpx.Client, urls: tuple[str, ...]) -> list[str]:
    """The engine reads these addresses again; the ones it could not read come back."""
    reply = http.post(FETCH, json={"urls": list(urls), "ttl": AFRESH}).raise_for_status().json()
    return [str(one.get("url")) for one in reply.get("errors") or [] if isinstance(one, dict)]


def main() -> None:
    lines = TASKS.read_text().splitlines()
    tasks = [task for task in map(Task.model_validate_json, lines) if task.address and task.engine]
    for task in tasks:
        urls = met(task, str(task.address))
        key = os.environ[KEY.format(str(task.engine).upper())]
        with httpx.Client(headers={HEADER: key}, timeout=WAIT) as http:
            failed = [url for some in batched(urls, MOST) for url in afresh(http, some)]
        say(f"{task.id}: {len(urls) - len(failed)} of {len(urls)} addresses read afresh")
        for url in failed:
            say(f"  not read: {url}")


if __name__ == "__main__":
    main()
