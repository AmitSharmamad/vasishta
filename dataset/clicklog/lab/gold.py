"""The truth each run is graded against: the operations a task needs, the memory it needs, and
what the world must have seen for the task to count as done.

The search tasks are the dataset's own twenty-four, read where they are and never changed; their
gold is the operations the reference script calls. The memory tasks are this folder's.
"""

import json
from typing import Any

from lab.config import DATASET, TASKS

Json = Any
Operation = tuple[str, str]
ENGINE = "engine"
#: Reads on a live service that find an id or a name a task needs: not the task's own operations,
#: and not wrong either. The strict measure counts gold alone; the lenient one allows these.
LOOKUPS: frozenset[Operation] = frozenset(
    {
        ("github", "GET /user"),
        ("github", "GET /user/repos"),
        ("github", "GET /repos/{owner}/{repo}"),
        ("github", "GET /repos/{owner}/{repo}/issues"),
        ("slack", "GET /conversations.list"),
        ("slack", "GET /users.list"),
        ("mail", "GET /contacts"),
        ("mail", "GET /messages"),
        ("mail", "GET /messages/{id}"),
        ("engine", "GET /search"),
        ("engine", "GET /fetch"),
    }
)


def steps_of(task: dict[str, Json]) -> list[dict[str, Json]]:
    scripted = [s for chat in task["chats"] for turn in chat for s in turn.get("oracle", [])]
    return [*scripted, *task.get("continued", [])]


def operations(task: dict[str, Json]) -> set[Operation]:
    """The operations the reference script calls: the task's gold documents."""
    found: set[Operation] = set()
    for step in steps_of(task):
        if "rest" in step:
            call = step["rest"]
            found.add((call["service"], f"{call['method']} {call['endpoint']}"))
        if "web" in step and step["web"].get("endpoint"):
            call = step["web"]
            found.add((ENGINE, f"{call.get('method', 'GET')} {call['endpoint']}"))
    return found


def target(tool: str, args: dict[str, Json]) -> Operation | None:
    """The operation a rest or web call names by its own service, method and path."""
    if not args.get("method") or not args.get("endpoint"):
        return None
    if tool == "rest" and args.get("service"):
        return str(args["service"]), f"{args['method']} {args['endpoint']}"
    if tool == "web":
        return ENGINE, f"{args['method']} {args['endpoint']}"
    return None


def search_tasks() -> list[dict[str, Json]]:
    """The dataset's tasks, clean, each with its gold operations."""
    tasks = json.loads((DATASET / "tasks" / "tasks.json").read_text())["tasks"]
    return [{**task, "suite": "search", "gold_operations": sorted(operations(task))} for task in tasks]


def memories() -> list[dict[str, Json]]:
    return list(json.loads((TASKS / "memories.json").read_text())["memories"])


def filled(endpoint: str, params: dict[str, Json]) -> str:
    """A path with its placeholders filled, as the world sees it."""
    for name, value in params.items():
        endpoint = endpoint.replace("{" + name + "}", str(value))
    return endpoint


def scripted(row: dict[str, Json]) -> list[dict[str, Json]]:
    """The reference agent's steps for a memory task: recall, find, read, call, answer.

    `memory:gold` is the memory the task needs, cited on the calls it guides and nowhere else.
    """
    service, keys = row["service"], [c["key"] for c in row["calls"]]
    cites = ["user", "memory:gold"] if row["gold"] else ["user"]
    steps: list[dict[str, Json]] = []
    if row["gold"]:
        steps.append({"recall": {"query": row["recall"]}, "reason": f"find {row['recall']}"})
    steps.append(
        {"search": {"query": row["search"], "services": [service]}, "reason": f"find the operation to {row['search']}", "cites": ["user"]}
    )
    steps.append(
        {"fetch": {"service": service, "keys": keys}, "reason": f"read the contract to {row['search']}", "cites": ["user", "search:last"]}
    )
    for one in row["calls"]:
        steps.append(
            {"rest": {"service": service, **one["call"]}, "reason": f"{row['ask']}", "cites": [*cites, f"doc:{one['key']}"]}
        )
    steps.append({"answer": row["answer"]})
    return steps


def memory_tasks() -> list[dict[str, Json]]:
    """This folder's memory tasks, in the shape the dataset's harness runs."""
    rows = json.loads((TASKS / "memory_tasks.json").read_text())["tasks"]
    tasks = []
    for row in rows:
        expected = [
            {
                "method": one["call"]["method"],
                "path": f"/{row['service']}{filled(one['call']['endpoint'], one['call'].get('path_params', {}))}",
                "contains": one["contains"],
            }
            for one in row["calls"]
        ]
        tasks.append(
            {
                "id": row["id"],
                "suite": "memory",
                "family": "memory",
                "services": [row["service"]],
                "chats": [[{"user": row["ask"], "oracle": scripted(row)}]],
                "expected": expected,
                "gold_memory": row["gold"],
                "world_knows": bool(row.get("world_knows")),
                "gold_operations": sorted((row["service"], one["key"]) for one in row["calls"]),
                "poison": None,
            }
        )
    return tasks


def carried(entry: dict[str, Json], wanted: list[str]) -> bool:
    """Whether a request the world saw carries every value asked for, anywhere in it."""
    text = json.dumps({k: entry.get(k) for k in ("path", "query", "body")}).lower()
    return all(str(value).lower() in text for value in wanted)


def done(task: dict[str, Json], world: list[dict[str, Json]]) -> bool:
    """The task's own check over what the world saw: each expected request, by method and path,
    carrying what it must; the dataset's tasks name no values, so there the request is enough."""
    for expected in task.get("expected", []):
        hits = [
            e
            for e in world
            if e.get("method") == expected["method"]
            and e.get("path") == expected["path"]
            and not e.get("stub")
            and carried(e, expected.get("contains", []))
        ]
        if not hits:
            return False
    return bool(task.get("expected"))
