# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""The golden package of each install task, made again from the vendor's own file of today.

    uv run --project vasishta python benchmark/golden.py [task [key ...]]

A task's `address` is where the vendor publishes its OpenAPI 3.1 file. The server's own reader
describes it, and the task's line in `tasks.jsonl` is written again with what the reader gives:
the config, the sign-in, and for each operation its key, its mark and the call it takes. With no
task named, every task that has an address is made again. Each key named after a task is a
sign-in operation of the vendor's, and is left out of that task.
A mark is set by hand, by what the operation does and never by its method: it asks when the call
changes something that stays or acts on someone, and does not when it only returns what is there.
The reader marks every operation as asking, so a remake keeps the mark of each operation the
golden already holds; an operation under `new` comes in asking and is to be marked by hand.
What the benchmark knows of REST is in this file alone.
"""

import hashlib
import json
import sys

import httpx
from pydantic import JsonValue
from shapes import TASKS, Task
from vasishta.world.core.described import Described, Document
from vasishta.world.services.publish import describe

#: The tool whose reader describes the vendor's file.
TOOL = "rest"
#: The config fields a golden package fixes; the version and the hash move with the vendor's file.
CONFIG = ("tool", "url", "engine")
#: The part of a document's content that is compared: the call it takes. The rest is prose.
PART = "api"
#: A vendor's file can be slow to come; a connection is not.
WAIT = httpx.Timeout(60, connect=10)


def say(line: str) -> None:
    sys.stdout.write(line + "\n")


def unit(document: Document, was: dict[str, JsonValue]) -> JsonValue:
    """One golden document: its key, the mark it had (the reader's when new) and its call."""
    held: dict[str, JsonValue] = json.loads(document.content)
    mark = was.get(document.key, document.hitl)
    return {"key": document.key, "hitl": mark, "content": {PART: held[PART]}}


def keys(package: dict[str, JsonValue]) -> dict[str, JsonValue]:
    """The key of each document a golden package holds, with its mark."""
    documents = package.get("documents")
    listed = documents if isinstance(documents, list) else []
    return {str(one["key"]): one["hitl"] for one in listed if isinstance(one, dict)}


def golden(
    name: JsonValue, described: Described, left: list[str], was: dict[str, JsonValue]
) -> dict[str, JsonValue]:
    """The golden package: the task's name, and the vendor's file as the server describes it."""
    config = described.config.model_dump(mode="json")
    return {
        "name": name,
        "config": {field: config[field] for field in CONFIG},
        "auth": described.auth.model_dump(mode="json"),
        "documents": [unit(one, was) for one in described.documents if one.key not in left],
    }


def remade(task: Task, address: str, left: list[str]) -> Task:
    """The task with its golden package made again from the file at its address, and told."""
    text = httpx.get(address, timeout=WAIT, follow_redirects=True).raise_for_status().text
    described = describe(TOOL, text)
    held = task.package or {}
    was = keys(held)
    made = golden(held.get("name"), described, left, was)
    now = keys(made)
    version = described.config.model_dump(mode="json")["version"]
    say(f"{task.id}: {len(now)} documents from {address}")
    say(f"  version {version}, sha256 {hashlib.sha256(text.encode()).hexdigest()}")
    say(f"  left out: {', '.join(left) or 'none'}")
    say(f"  new: {', '.join(key for key in now if key not in was) or 'none'}")
    say(f"  gone: {', '.join(key for key in was if key not in now) or 'none'}")
    return task.model_copy(update={"package": made})


def main() -> None:
    named, left = sys.argv[1:2], sys.argv[2:]
    lines = TASKS.read_text().splitlines()
    for spot, line in enumerate(lines):
        task = Task.model_validate_json(line)
        if task.address is not None and named in ([], [task.id]):
            again = remade(task, task.address, left)
            lines[spot] = json.dumps(again.model_dump(mode="json", exclude_defaults=True))
    TASKS.write_text("".join(line + "\n" for line in lines))


if __name__ == "__main__":
    main()
