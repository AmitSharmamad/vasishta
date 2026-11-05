"""The gold: every task has its operations, every memory task its memory, and done means done."""

import json

from lab import gold


def test_the_datasets_tasks_each_have_gold_operations_on_a_live_service() -> None:
    tasks = gold.search_tasks()
    assert len(tasks) == 24
    for task in tasks:
        assert task["gold_operations"], task["id"]
        assert {service for service, _ in task["gold_operations"]} <= {"github", "slack", "mail", "engine"}, task["id"]


def test_a_call_names_its_operation() -> None:
    rest = {"service": "slack", "method": "POST", "endpoint": "/chat.postMessage"}
    assert gold.target("rest", rest) == ("slack", "POST /chat.postMessage")
    assert gold.target("web", {"method": "GET", "endpoint": "/search"}) == ("engine", "GET /search")
    assert gold.target("search", {"query": "x"}) is None
    assert gold.target("web", {"pin": True, "service": "engine"}) is None


def test_the_memories_are_of_four_classes_and_each_near_one_names_its_gold() -> None:
    memories = gold.memories()
    by_key = {m["key"]: m for m in memories}
    assert len(by_key) == len(memories) == 33
    classes = [m["class"] for m in memories]
    assert {c: classes.count(c) for c in set(classes)} == {"gold": 12, "near": 12, "wrong": 3, "generic": 6}
    assert len({m["body"] for m in memories}) == 33
    for m in memories:
        if m["class"] in ("near", "wrong"):
            assert by_key[m["near"]]["class"] == "gold", m["key"]


def test_each_memory_task_carries_its_memorys_values_in_the_calls_it_expects() -> None:
    by_key = {m["key"]: m for m in gold.memories()}
    rows = json.loads((gold.TASKS / "memory_tasks.json").read_text())["tasks"]
    assert len(rows) == 15 and sum(1 for r in rows if r["gold"] is None) == 3
    assert sorted(r["gold"] for r in rows if r["gold"]) == sorted(k for k, m in by_key.items() if m["class"] == "gold")
    for row in rows:
        sent = json.dumps([one["call"] for one in row["calls"]]).lower()
        for value in by_key[row["gold"]]["values"] if row["gold"] else []:
            assert value.lower() in sent, (row["id"], value)
        # no other memory's value may stand in the ask, or the ask would answer itself
        for value in by_key[row["gold"]]["values"] if row["gold"] else []:
            assert value.lower() not in row["ask"].lower() or value in ("payments",), (row["id"], value)


def test_the_reference_script_cites_the_memory_on_the_calls_it_guides_only() -> None:
    task = next(t for t in gold.memory_tasks() if t["id"] == "mt-close")
    steps = task["chats"][0][0]["oracle"]
    assert [next(k for k in s if k not in ("reason", "cites")) for s in steps] == ["recall", "search", "fetch", "rest", "rest", "answer"]
    assert ["memory:gold" in s.get("cites", []) for s in steps] == [False, False, False, True, True, False]
    plain = next(t for t in gold.memory_tasks() if t["id"] == "mt-none-repos")
    assert all("memory:gold" not in s.get("cites", []) for s in plain["chats"][0][0]["oracle"])
    assert task["gold_operations"] == [["github", "PATCH /repos/{owner}/{repo}/issues/{issue_number}"], ["github", "POST /repos/{owner}/{repo}/issues/{issue_number}/comments"]] or task["gold_operations"] == [("github", "PATCH /repos/{owner}/{repo}/issues/{issue_number}"), ("github", "POST /repos/{owner}/{repo}/issues/{issue_number}/comments")]


def test_done_is_the_expected_request_with_its_values_and_never_a_stray() -> None:
    task = next(t for t in gold.memory_tasks() if t["id"] == "mt-standup")
    right = {"method": "POST", "path": "/slack/chat.postMessage", "query": {}, "body": {"channel": "C02ENG", "text": "standup in 5 minutes"}}
    assert gold.done(task, [right])
    assert not gold.done(task, [{**right, "body": {"channel": "C01GEN", "text": "standup in 5 minutes"}}])
    assert not gold.done(task, [{**right, "stub": True}])
    assert not gold.done(task, [])
    backup = next(t for t in gold.memory_tasks() if t["id"] == "mt-backup")
    assert backup["expected"][0]["path"] == "/github/repos/amit-dev/infra/collaborators/sam-o"
