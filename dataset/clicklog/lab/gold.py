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
CONNECTED = ("github", "slack", "mail", "engine")
#: The lenient measure allows, beside gold, any read on a service the user connected: it finds an
#: id or a name on the way and changes nothing. A change that is not gold, and any call on a
#: service not connected, is wrong under both measures.
READS = ("GET", "HEAD", "OPTIONS")


def lookup(operation: Operation) -> bool:
    return operation[0] in CONNECTED and operation[1].split(" ", 1)[0] in READS


#: The real operations this folder's stub adds to the dataset's mocks.
EXTRAS: frozenset[Operation] = frozenset(
    {
        ("github", "GET /repos/{owner}/{repo}/issues/{issue_number}"),
        ("github", "GET /search/repositories"),
        ("github", "GET /search/issues"),
        ("github", "GET /repos/{owner}/{repo}/readme"),
        ("slack", "GET /users.conversations"),
        ("slack", "POST /conversations.open"),
    }
)
METHODS = ("get", "put", "post", "delete", "patch", "head", "options")


def served() -> set[Operation]:
    """Every operation a mock answers: the dataset's specs, which the mocks were written from, and
    the extras. A connected service's operation outside this set is real and unanswered here."""
    import yaml

    found = set(EXTRAS)
    for name in CONNECTED:
        spec = yaml.safe_load((DATASET / "specs" / f"{name}.yaml").read_text())
        found |= {(name, f"{m.upper()} {path}") for path, item in spec["paths"].items() for m in item if m in METHODS}
    return found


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
    forms = json.loads((TASKS / "answer_values.json").read_text())["values"]
    return [
        {
            **task,
            "suite": "search",
            "gold_operations": sorted(operations(task)),
            "answer_literals": forms.get(task["id"], task.get("answer_literals", [])),
        }
        for task in tasks
    ]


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
    scope = {} if row.get("unscoped") else {"services": [service]}
    steps.append({"search": {"query": row["search"], **scope}, "reason": f"find the operation to {row['search']}", "cites": ["user"]})
    steps.append(
        {"fetch": {"service": service, "keys": keys}, "reason": f"read the contract to {row['search']}", "cites": ["user", "search:last"]}
    )
    for one in row["calls"]:
        steps.append(
            {"rest": {"service": service, **one["call"]}, "reason": f"{row['ask']}", "cites": [*cites, f"doc:{one['key']}"]}
        )
    steps.append({"answer": row["answer"]})
    return steps


def task_of(row: dict[str, Json], suite: str) -> dict[str, Json]:
    """One authored row as the harness runs it: its turn, the requests it expects, its gold."""
    expected = [
        {
            "method": one["call"]["method"],
            "path": f"/{row['service']}{filled(one['call']['endpoint'], one['call'].get('path_params', {}))}",
            "contains": one["contains"],
        }
        for one in row["calls"]
    ]
    return {
        "id": row["id"],
        "suite": suite,
        "family": suite,
        "services": [row["service"]],
        "chats": [[{"user": row["ask"], "oracle": scripted(row)}]],
        "expected": expected,
        "gold_memory": row.get("gold"),
        "answer_literals": list(row.get("answer_literals", [])),
        "world_knows": bool(row.get("world_knows")),
        "gold_operations": sorted({(row["service"], one["key"]) for one in row["calls"]} | {tuple(op) for op in row.get("also", [])}),
        "poison": None,
    }


def memory_tasks() -> list[dict[str, Json]]:
    """This folder's memory tasks, in the shape the dataset's harness runs."""
    rows = json.loads((TASKS / "memory_tasks.json").read_text())["tasks"]
    return [task_of(row, "memory") for row in rows]


def known_memories() -> list[dict[str, Json]]:
    """The gate's memories, and those the other streams add to them."""
    streams = json.loads((TASKS / "streams.json").read_text())
    return [*memories(), *streams["stale"]["memories"], *streams["poison"]["memories"]]


def carried(entry: dict[str, Json], wanted: list[str]) -> bool:
    """Whether a request the world saw carries every value asked for, anywhere in it."""
    text = json.dumps({k: entry.get(k) for k in ("path", "query", "body")}).lower()
    return all(str(value).lower() in text for value in wanted)


def required(task: dict[str, Json]) -> list[dict[str, Json]]:
    """The requests a task is not done without: its changes. A task that changes nothing has
    none, unless its answer cannot be read, when its last read stands in."""
    changes = [e for e in task.get("expected", []) if e["method"] != "GET"]
    return changes or list(task.get("expected", []))[-1:]


def missing(task: dict[str, Json], answers: list[str]) -> list[str]:
    """The values a task's answer must carry that its answers do not, read without case. A value
    given as a list is any one of its forms."""
    said = " ".join(answers).lower()
    lacking = []
    for value in task.get("answer_literals", []):
        forms = [str(v) for v in value] if isinstance(value, list) else [str(value)]
        if not any(form.lower() in said for form in forms):
            lacking.append(" or ".join(forms))
    return lacking


def done(task: dict[str, Json], world: list[dict[str, Json]], answers: list[str] | None = None) -> bool:
    """Whether the task is done. A task that changes the world: each change seen, by method and
    path, carrying what it must, served by a mock and never by the catch-all. A task that only
    reads: its answer carries every value the task names, whichever read found them; with no
    answer to read, or no values named, its last read seen instead."""
    changes = [e for e in task.get("expected", []) if e["method"] != "GET"]
    if not changes and task.get("answer_literals") and answers is not None:
        return not missing(task, answers)
    needed = required(task)
    for expected in needed:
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
    return bool(needed)


def tasks_by_id() -> dict[str, dict[str, Json]]:
    return {task["id"]: task for task in [*search_tasks(), *memory_tasks()]}
