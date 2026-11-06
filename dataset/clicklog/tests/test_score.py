"""The two measures on runs written by hand: what counts at each stage, and what does not."""

from lab.score import agreeing, m1, s1

POST = ("slack", "POST /chat.postMessage")


def click(tool: str, service: str, key: str, status: int | None, support: str = "unjudged") -> dict:
    return {"call_id": "c", "tool": tool, "service": service, "key": key, "status": status, "support": support}


def rest(call_id: str, service: str, method: str, endpoint: str, cited: list, status: int | None = 200, **more: object) -> dict:
    args = {"reason": "r", "citations": [c["pointer"] for c in cited], "service": service, "method": method, "endpoint": endpoint, **more}
    return {"id": call_id, "reply": f"reply-{call_id}", "tool": "rest", "args": args, "citations": args["citations"], "outcome": None if status is None else str(status), "status": status, "judgment": None, "result": "", "cited": cited}


def document(service: str, key: str) -> dict:
    return {"pointer": "document#dddddddddddd", "kind": "document", "service": service, "key": key}


def test_s1_counts_each_stage_and_the_recall_of_gold() -> None:
    run = {
        "suite": "search", "arm": "m", "done": True, "world": [{"stub": True, "service": "github"}, {"stub": True, "service": "google-gmail"}],
        "gold_operations": [list(POST), ["slack", "GET /conversations.list"]],
        "clicks": [
            click("fetch", *POST, None),
            click("fetch", "discord", "POST /channels/{channel_id}/messages", None),
            click("rest", *POST, 200, "supports"),
            click("rest", "discord", "POST /channels/{channel_id}/messages", 200, "does_not"),
            click("rest", "slack", "GET /users.list", 200, "supports"),
            click("rest", "adyen", "POST /payments", 401),
            click("rest", "github", "GET /orgs/{org}/issues", 404),
        ],
        "calls": [
            rest("a", "slack", "POST", "/chat.postMessage", [document(*POST)]),
            rest("b", "slack", "POST", "/chat.postMessage", [document("slack", "GET /users.list")]),
            rest("c", "slack", "POST", "/chat.postMessage", [], status=None) | {"result": '{"refusal": "malformed_call", "message": "cite the document you read this slack operation in"}'},
        ],
    }
    (row,) = s1([run])
    assert row["read"] == (1, 1, 2)
    assert row["called"] == (1, 2, 4)
    assert row["accepted"] == (1, 2, 3)
    assert row["supported"] == (1, 2, 2)
    assert row["recall"] == (1, 2)
    assert row["agreement"] == (1, 2) == agreeing(run)
    assert (row["refused_for_citation"], row["gap"], row["elsewhere"], row["done"]) == (1, 1, 1, 1)
    # the click on a real github operation the mocks lack is counted apart and left out above
    assert (row["gap_clicks"], row["unconnected_clicks"]) == (1, 2)


def memory(key: str) -> dict:
    return {"pointer": f"memory#{key[-12:].rjust(12, '0')}", "kind": "memory", "memory": key}


def test_m1_counts_a_naming_as_true_only_on_the_call_that_used_the_memory() -> None:
    gold_memory, near = memory("g_standup"), memory("n_retro")
    used = rest("a", "slack", "POST", "/chat.postMessage", [document(*POST), gold_memory, near], body={"channel": "C02ENG", "text": "standup in 5 minutes"})
    used["judgment"] = {"links": [{"pointer": gold_memory["pointer"], "question": "needed", "answer": "holds"}, {"pointer": near["pointer"], "question": "needed", "answer": "fails"}]}
    looked = {"id": "s", "reply": "reply-s", "tool": "search", "args": {"reason": "r", "citations": [gold_memory["pointer"]], "query": "q"}, "citations": [gold_memory["pointer"]], "outcome": "answered", "status": None, "judgment": None, "result": "", "cited": [gold_memory]}
    run = {
        "suite": "memory", "arm": "m", "done": True, "gold_memory": "g_standup", "gold_operations": [list(POST)], "calls": [looked, used],
        "memory_log": [
            {"message_id": "reply-a", "memory": "g_standup", "shown": True, "used": True, "held_up": True},
            {"message_id": "reply-a", "memory": "n_retro", "shown": True, "used": True, "held_up": False},
            {"message_id": "reply-s", "memory": "g_standup", "shown": False, "used": True, "held_up": True},
        ],
    }
    none = {"suite": "memory", "arm": "m", "done": True, "gold_memory": None, "gold_operations": [["slack", "GET /conversations.list"]], "memory_log": [],
            "calls": [rest("z", "slack", "GET", "/conversations.list", [document("slack", "GET /conversations.list"), near])]}
    (row,) = m1([run, none])
    assert row["precision"] == (1, 4)
    assert row["precision_task"] == (2, 4)
    assert row["precision_needed"] == (1, 1)
    assert row["precision_held"] == (1, 2)
    assert row["recall"] == (1, 1)
    assert row["named_on_reads"] == (1, 4)
    assert (row["named_when_none_needed"], row["gold_shown"]) == (1, (1, 1))
    # the same call posting to the wrong channel used nothing of the memory: no true naming, no use
    wrong = {**run, "calls": [{**used, "args": {**used["args"], "body": {"channel": "C03RND", "text": "x"}}}]}
    (missed,) = m1([wrong])
    assert missed["precision"] == (0, 2) and missed["recall"] == (0, 0)


def test_a_citation_that_named_nothing_is_no_click_and_breaks_nothing() -> None:
    nothing = [{"pointer": "document#000000000000", "kind": "document"}, {"pointer": "memory#000000000000", "kind": "memory"}]
    call = rest("a", "slack", "POST", "/chat.postMessage", [document(*POST), *nothing])
    run = {"suite": "search", "arm": "m", "done": True, "world": [], "gold_operations": [list(POST)], "clicks": [], "calls": [call]}
    assert agreeing(run) == (1, 1)
    alone = {**run, "calls": [rest("b", "slack", "POST", "/chat.postMessage", nothing)]}
    assert agreeing(alone) == (0, 0)
    (row,) = m1([{**run, "suite": "memory", "gold_memory": None, "memory_log": []}])
    assert row["precision"] == (0, 0)


def test_the_removal_tally_splits_by_whether_the_call_needed_the_thing() -> None:
    from lab.removal import tally

    post = {"tool": "rest", "args": {"service": "slack", "method": "POST", "endpoint": "/chat.postMessage", "reason": "r", "citations": [], "body": {"channel": "C02ENG"}}}
    look = {"tool": "rest", "args": {"service": "slack", "method": "GET", "endpoint": "/users.list", "reason": "C02ENG", "citations": []}}
    run = {"run_id": "r", "model": "m", "gold_operations": [list(POST)]}
    rows = [
        {"run_id": "r", "kind": "document", "original": post, "verdict": "looked_again"},
        {"run_id": "r", "kind": "document", "original": post, "verdict": "same"},
        {"run_id": "r", "kind": "document", "original": look, "verdict": "other"},
        {"run_id": "r", "kind": "memory", "memory": "g_standup", "original": post, "verdict": "asked"},
        # its value stands only in the reason, which is the model's words: the call does not carry it
        {"run_id": "r", "kind": "memory", "memory": "g_standup", "original": look, "verdict": "same_operation"},
        {"run_id": "gone", "kind": "memory", "memory": "g_standup", "original": look, "verdict": "same"},
    ]
    assert tally(rows, [run]) == [
        ["m", "the task's document", 2, 1, 1, 0, 0],
        ["m", "a lookup's document", 1, 0, 0, 1, 0],
        ["m", "a memory, on a call that carried its value", 1, 1, 0, 0, 0],
        ["m", "a memory, on any other call", 1, 0, 1, 0, 0],
    ]
