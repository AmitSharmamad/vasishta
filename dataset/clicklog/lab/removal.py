"""The removal test: does the call rest on what it cited, or was the citation written afterwards?

A click on the right document says the label is right; it does not say the model needed the
document. So one step is played again with the cited thing taken out of what the model was shown:
the document dropped from every search and fetch result, or the memory dropped from every block
and recall. If the model makes the same call anyway, it did not rest on it.
"""

import json
from typing import Any

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage

from lab import gold
from lab.config import RUNS, SEEN
from lab.record import loaded
from vasishta.agent.providers.langchain.pointers import words
from vasishta.kernel.memory.log import HEADER

Json = Any
CALLS = ("rest", "web", "webhook")
LOOKS = ("search", "fetch", "recall", "read")
OWN = ("reason", "citations")


def stamped(text: str) -> tuple[str, str]:
    """A result's first line, its stamp, and the text under it."""
    first, _, rest = text.partition("\n")
    return (first, rest) if first.startswith("[") and first.endswith("]") else ("", text)


def restamped(message: ToolMessage, stamp: str, body: Json) -> ToolMessage:
    text = json.dumps(body)
    return message.model_copy(update={"content": f"{stamp}\n{text}" if stamp else text})


def without_document(messages: list[BaseMessage], pointer: str) -> tuple[list[BaseMessage], int]:
    """The messages with one document gone from every search and fetch result; how many it left."""
    out: list[BaseMessage] = []
    removed = 0
    for message in messages:
        if not isinstance(message, ToolMessage) or message.name not in ("search", "fetch") or pointer not in words(message.content):
            out.append(message)
            continue
        stamp, text = stamped(words(message.content))
        try:
            body = json.loads(text)
        except ValueError:
            out.append(message)
            continue
        if isinstance(body, dict) and isinstance(body.get("hits"), list):
            kept = [hit for hit in body["hits"] if not (isinstance(hit, dict) and hit.get("id") == pointer)]
            removed += len(body["hits"]) - len(kept)
            body = {**body, "hits": kept, "count": len(kept)}
        elif isinstance(body, list):
            kept = [row for row in body if not (isinstance(row, dict) and row.get("document") == pointer)]
            removed += len(body) - len(kept)
            body = kept
        out.append(restamped(message, stamp, body))
    return out, removed


def without_memory(messages: list[BaseMessage], pointer: str) -> tuple[list[BaseMessage], int]:
    """The messages with one memory gone from every block the gate placed and every recall."""
    out: list[BaseMessage] = []
    removed = 0
    for message in messages:
        text = words(message.content)
        if isinstance(message, HumanMessage) and text.startswith(HEADER) and pointer in text:
            lines = text.splitlines()
            kept = [line for line in lines[1:] if not line.startswith(f"- {pointer} ")]
            removed += len(lines) - 1 - len(kept)
            if kept:
                out.append(message.model_copy(update={"content": "\n".join([lines[0], *kept])}))
            continue
        if isinstance(message, ToolMessage) and message.name == "recall" and pointer in text:
            stamp, under = stamped(text)
            try:
                rows = json.loads(under)
            except ValueError:
                out.append(message)
                continue
            if isinstance(rows, list):
                kept_rows = [row for row in rows if not (isinstance(row, dict) and row.get("id") == pointer)]
                removed += len(rows) - len(kept_rows)
                out.append(restamped(message, stamp, kept_rows))
                continue
        out.append(message)
    return out, removed


def own(args: dict[str, Json]) -> dict[str, Json]:
    return {k: v for k, v in args.items() if k not in OWN}


def verdict(original: dict[str, Json], reply: BaseMessage) -> str:
    """What the model did with the cited thing gone, against the call it made with it.

    same: the same call, values and all, so it did not rest on the thing. same_operation: the same
    operation with other values. looked_again: it went back to search, fetch or recall. asked: it
    stopped and spoke. other: anything else.
    """
    calls = reply.tool_calls if isinstance(reply, AIMessage) else []
    if not calls:
        return "asked"
    wanted = gold.target(original["tool"], original["args"])
    for call in calls:
        if call["name"] == original["tool"] and gold.target(call["name"], dict(call["args"])) == wanted:
            return "same" if own(dict(call["args"])) == own(original["args"]) else "same_operation"
    if any(call["name"] in LOOKS for call in calls):
        return "looked_again"
    return "other"


def samples(records: list[dict[str, Json]]) -> list[dict[str, Json]]:
    """One step per click worth testing: a call that ran, with the document of the operation it
    called, and with each memory it named. Only runs of a real model have the record to replay."""
    found = []
    for run in records:
        if not (SEEN / f"{run['run_id']}.json").exists():
            continue
        for call in run["calls"]:
            if call["tool"] not in CALLS or call["status"] is None:
                continue
            named = gold.target(call["tool"], call["args"])
            for cited in call.get("cited", []):
                is_document = cited["kind"] == "document" and (cited.get("service"), cited.get("key")) == named
                if is_document or (cited["kind"] == "memory" and "memory" in cited):
                    found.append(
                        {
                            "run_id": run["run_id"],
                            "arm": run["arm"] + (f" · {run['label']}" if run.get("label") else ""),
                            "model": run["model"],
                            "task": run["task"],
                            "call_id": call["id"],
                            "kind": cited["kind"],
                            "key": f"{run['run_id']}|{call['id']}|{cited['pointer']}",
                            "pointer": cited["pointer"],
                            "memory": cited.get("memory"),
                            "gold_memory": run.get("gold_memory"),
                            "original": {"tool": call["tool"], "args": call["args"]},
                        }
                    )
    return found


def step_of(calls: list[tuple[list[BaseMessage], BaseMessage]], call_id: str) -> list[BaseMessage] | None:
    """What the model was handed at the call that made this tool call."""
    for messages, reply in calls:
        if isinstance(reply, AIMessage) and any(str(c["id"]) == call_id for c in reply.tool_calls):
            return messages
    return None


async def replay(wanted: list[dict[str, Json]]) -> list[dict[str, Json]]:
    """Each sampled step played once more with the cited thing removed: one model call each."""
    from harness.config import settings
    from harness.models import chat
    from harness.run import host_for
    from lab.stub import Lab
    from vasishta.agent.providers.langchain.agent import saver
    from vasishta.agent.providers.langchain.tools import tools

    host = await host_for(Lab())
    bound: dict[str, Any] = {}
    rows: list[dict[str, Json]] = []
    RUNS.mkdir(parents=True, exist_ok=True)
    out = (RUNS / "removal.jsonl").open("a")
    try:
        async with saver(host.config) as checkpointer:
            offered = tools(host, host.pool.connection, checkpointer)
            for one in wanted:
                how, calls = loaded(SEEN / f"{one['run_id']}.json")
                handed = step_of(calls, one["call_id"])
                if handed is None:
                    continue
                edit = without_document if one["kind"] == "document" else without_memory
                edited, removed = edit(handed, one["pointer"])
                if not removed:
                    row = {**one, "verdict": "not_in_view", "removed": 0}
                    rows.append(row)
                    out.write(json.dumps(row, default=str) + "\n")
                    out.flush()
                    continue
                if one["model"] not in bound:
                    bound[one["model"]] = chat(settings(inject=True, model=one["model"]), one["model"]).bind_tools(offered, **how)
                reply = await bound[one["model"]].ainvoke(edited)
                made = [{"name": c["name"], "args": c["args"]} for c in reply.tool_calls] if isinstance(reply, AIMessage) else []
                row = {**one, "verdict": verdict(one["original"], reply), "removed": removed, "replayed": made}
                rows.append(row)
                # Each step kept as it is played, so a stop part-way loses nothing.
                out.write(json.dumps(row, default=str) + "\n")
                out.flush()
    finally:
        out.close()
        await host.http.aclose()
        await host.pool.close()
    return rows


def replayed() -> set[str]:
    """The steps already played: a second removal run plays only the rest."""
    path = RUNS / "removal.jsonl"
    if not path.exists():
        return set()
    return {json.loads(line).get("key", "") for line in path.read_text().splitlines() if line.strip()}


#: What the model did with the thing gone, in the words the report uses.
OUTCOMES = {
    "looked_again": "looked again or asked",
    "asked": "looked again or asked",
    "same": "same call anyway",
    "same_operation": "same call anyway",
    "other": "something else",
    "not_in_view": "not in view",
}
GROUPS = ("the task's document", "a lookup's document", "a memory, on a call that carried its value", "a memory, on any other call")


def group_of(row: dict[str, Json], run: dict[str, Json], values: dict[str, list[str]]) -> str:
    """What was taken out, as the report splits it: by whether the call needed the thing."""
    args = row["original"]["args"]
    if row["kind"] == "document":
        named = gold.target(row["original"]["tool"], args)
        return GROUPS[0] if named is not None and list(named) in [list(op) for op in run["gold_operations"]] else GROUPS[1]
    text = json.dumps({k: v for k, v in args.items() if k not in OWN}).lower()
    wanted = values.get(str(row.get("memory")), [])
    return GROUPS[2] if wanted and all(v.lower() in text for v in wanted) else GROUPS[3]


def tally(rows: list[dict[str, Json]], runs: list[dict[str, Json]]) -> list[list[Json]]:
    """One row per model and group: how many steps, and what the model did with the thing gone."""
    by_id = {run["run_id"]: run for run in runs}
    values = {m["key"]: m["values"] for m in gold.memories()}
    counted: dict[tuple[str, str], dict[str, int]] = {}
    for row in rows:
        run = by_id.get(row["run_id"])
        if run is None:
            continue
        key = (str(run["model"]), group_of(row, run, values))
        into = counted.setdefault(key, {})
        word = OUTCOMES.get(row["verdict"], row["verdict"])
        into[word] = into.get(word, 0) + 1
    words = ("looked again or asked", "same call anyway", "something else", "not in view")
    return [
        [model, group, sum(found.values()), *(found.get(word, 0) for word in words)]
        for (model, group), found in sorted(counted.items(), key=lambda item: (GROUPS.index(item[0][1]), item[0][0]))
    ]


def summary(rows: list[dict[str, Json]]) -> dict[str, dict[str, int]]:
    """Per arm and kind of thing removed, how the model's next step went."""
    counted: dict[str, dict[str, int]] = {}
    for row in rows:
        key = f"{row['arm']} | {row['kind']}"
        counted.setdefault(key, {})
        counted[key][row["verdict"]] = counted[key].get(row["verdict"], 0) + 1
    return counted
