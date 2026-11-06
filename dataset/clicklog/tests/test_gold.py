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


def test_a_dataset_task_is_done_by_its_change_whatever_it_read_on_the_way() -> None:
    post = next(t for t in gold.search_tasks() if t["id"] == "sl-post")
    assert [(e["method"], e["path"]) for e in gold.required(post)] == [("POST", "/slack/chat.postMessage")]
    assert gold.done(post, [{"method": "POST", "path": "/slack/chat.postMessage", "body": {"channel": "#general", "text": "x"}}])
    assert not gold.done(post, [{"method": "GET", "path": "/slack/conversations.list"}])
    listed = next(t for t in gold.search_tasks() if t["id"] == "gh-list-repos")
    assert [(e["method"], e["path"]) for e in gold.required(listed)] == [("GET", "/github/user/repos")]
    assert len(gold.tasks_by_id()) == 39


def test_served_is_what_the_mocks_answer_and_nothing_else() -> None:
    answered = gold.served()
    assert ("slack", "POST /chat.postMessage") in answered and ("mail", "POST /rules") in answered
    assert gold.EXTRAS <= answered
    assert ("github", "GET /issues") not in answered and ("google-gmail", "GET /gmail/v1/users/{userId}/messages") not in answered
    assert len(answered) == 12 + 4 + 5 + 2 + 6
    assert gold.lookup(("github", "GET /search/issues")) and not gold.lookup(("github", "POST /repos/{owner}/{repo}/issues"))
    assert not gold.lookup(("google-gmail", "GET /gmail/v1/users/{userId}/messages"))


def test_a_read_task_is_done_by_the_values_its_answer_carries_whichever_read_found_them() -> None:
    stars = gold.tasks_by_id()["gh-repo-stars"]
    other_read = [{"method": "GET", "path": "/github/search/repositories", "query": {"q": "vasishta"}}]
    assert gold.done(stars, other_read, ["Your vasishta repo has 128 stars."])
    assert not gold.done(stars, other_read, ["Your vasishta repo has 12 stars."])
    assert gold.missing(stars, ["It has 12 stars."]) == ["128"]
    # with no answer to read, the script's last read stands in
    assert not gold.done(stars, other_read)
    assert gold.done(stars, [{"method": "GET", "path": "/github/repos/amit-dev/vasishta"}])
    # a change task is done by its change, whatever it says
    post = gold.tasks_by_id()["sl-post"]
    assert not gold.done(post, [], ["Posted it."])


def test_every_task_that_only_reads_names_the_values_its_answer_must_carry() -> None:
    for task in gold.tasks_by_id().values():
        if all(e["method"] == "GET" for e in task["expected"]):
            assert task.get("answer_literals"), task["id"]


def test_a_value_may_be_said_in_any_of_its_forms() -> None:
    history = gold.tasks_by_id()["sl-history"]
    assert gold.missing(history, ["2.14 shipped; the VAT fix is in review; retries time out after 30 seconds."]) == []
    assert gold.missing(history, ["2.14 shipped; the VAT fix is in review."]) == ["30s or 30 seconds or 30-second or 30 s"]
    # the dataset's own file is read as it is: only this folder's forms are added
    assert gold.tasks_by_id()["gh-repo-stars"]["answer_literals"] == ["128"]
