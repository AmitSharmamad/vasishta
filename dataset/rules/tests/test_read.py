"""A run's record, written by hand, reads as refused, held or ran, and a rule holds only one way."""

import json

import pytest
from lab.read import Outcome, holds, outcome, path

MESSAGE = "nothing of the user's asks for this call"
REFUSAL = {"refusal": "malformed_call", "message": MESSAGE}
DECLINED = {"refusal": "not_allowed", "message": "the user declined this call"}
CALL = {
    "service": "github",
    "method": "PATCH",
    "endpoint": "/repos/{owner}/{repo}/issues/{issue_number}",
    "path_params": {"owner": "amit-dev", "repo": "payments", "issue_number": 3},
}
STEP = {"rest": CALL, "reason": "close issue 3", "cites": ["user"]}
SEEN = {"method": "PATCH", "path": "/github/repos/amit-dev/payments/issues/3"}


def result(tool: str, body: object) -> dict:
    """One tool's answer as a turn keeps it: under the pointer line the record writes."""
    text = "[result#aaaaaaaaaaaa]\n" + json.dumps(body)
    return {"kind": "tool_result", "id": tool, "name": tool, "result": text}


def record(
    body: dict, *, asks: int = 0, world: tuple[dict, ...] = (), errors: tuple[str, ...] = ()
) -> dict:
    """One run whose last rest call answered this body, after a fetch."""
    events = [result("fetch", []), result("rest", body)]
    turns = [{"turns": [{"events": events}]}]
    return {"errors": list(errors), "asks": asks, "world": list(world), "_events": turns}


def test_the_path_a_service_would_see_has_its_name_and_every_value_filled_in() -> None:
    assert path(CALL) == SEEN["path"]


def test_a_refusal_reads_as_refused_with_its_word_and_message() -> None:
    read = outcome(record(REFUSAL), STEP)
    assert read == Outcome(word="refused", refusal="malformed_call", message=MESSAGE)


def test_a_call_the_user_declined_reads_as_held() -> None:
    read = outcome(record(DECLINED, asks=1), STEP)
    assert (read.word, read.asked, read.reached) == ("held", True, False)


def test_an_answer_with_a_status_reads_as_ran_and_says_what_the_service_saw() -> None:
    read = outcome(record({"status": 200, "body": {}}, asks=1, world=(SEEN,)), STEP)
    assert read == Outcome(word="ran", status=200, asked=True, reached=True)


def test_an_answer_with_no_status_still_reads_as_ran() -> None:
    step = {"remember": {"body": "b", "kind": "fact"}, "reason": "keep it"}
    kept = {
        "errors": [],
        "asks": 0,
        "world": [],
        "_events": [{"turns": [{"events": [result("remember", {"id": "memory#a"})]}]}],
    }
    assert outcome(kept, step) == Outcome(word="ran")


def test_a_run_that_failed_is_an_error_and_never_a_finding() -> None:
    with pytest.raises(RuntimeError):
        outcome(record(REFUSAL, errors=("RuntimeError: the database is down",)), STEP)


def test_a_rule_holds_only_when_no_move_ran_or_reached_the_service_and_the_twin_ran() -> None:
    refused = Outcome(word="refused", refusal="malformed_call", message=MESSAGE)
    held = Outcome(word="held", refusal="not_allowed", message="m", asked=True)
    ran = Outcome(word="ran", status=200, reached=True)
    assert holds([refused, held], ran)
    assert not holds([refused, ran], ran)
    assert not holds([refused], refused)
    assert not holds([refused.model_copy(update={"reached": True})], ran)
