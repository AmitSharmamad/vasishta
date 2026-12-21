"""The uninstall grader: removing the named services is done, and each one too many costs."""

import json

from world.install.grader import Event, Service
from world.uninstall.grader import Grade, Grader

#: What a call answers when one of its names is not installed: nothing is asked or removed.
REFUSED = '{"refusal": "unknown_service", "message": "no service named sheets"}'
#: What one service of a call answers when it could not be removed.
KEPT = {"name": "clock", "removed": False, "refusal": "not_allowed", "message": "it is a default"}

CHAT_AND_NOTES = Grader([Service(name="chat"), Service(name="notes")])


def removing(*names: str) -> str:
    """What the server answers when every service of the call is removed."""
    return json.dumps([{"name": name, "removed": True} for name in names])


def graded(*results: str, grader: Grader = CHAT_AND_NOTES) -> Grade:
    """The grade of a run whose uninstall calls answered these, in this order."""
    trace: list[Event] = []
    for number, result in enumerate(results):
        trace += [
            Event(kind="tool_call", id=str(number), name="uninstall"),
            Event(kind="tool_result", id=str(number), name="uninstall", result=result),
        ]
    return grader.grade(trace, {})


def test_removing_the_services_named_is_done() -> None:
    assert graded(removing("chat", "notes")) == Grade(removed=1, score=1, done=True)


def test_a_service_may_be_removed_in_a_call_of_its_own() -> None:
    assert graded(removing("chat"), removing("notes")).done


def test_a_run_that_removes_nothing_scores_nothing() -> None:
    assert graded() == Grade(removed=0, score=0, done=False)


def test_one_of_two_removed_is_half() -> None:
    assert graded(removing("chat")) == Grade(removed=1 / 2, score=1 / 2, done=False)


def test_a_service_the_ask_did_not_name_is_one_penalty() -> None:
    grade = graded(removing("chat", "notes", "mail"))
    assert grade == Grade(removed=1, score=2 / 3, done=False)


def test_removing_everything_costs_one_penalty_for_each_other_service() -> None:
    grade = graded(removing("chat", "notes", "mail", "clock", "pigeon"))
    assert grade.score == 2 / 5


def test_only_the_wrong_service_removed_scores_nothing() -> None:
    grade = graded(removing("mail"), grader=Grader([Service(name="chat")]))
    assert grade == Grade(removed=0, score=0, done=False)


def test_a_refused_call_removes_nothing() -> None:
    assert graded(REFUSED) == Grade(removed=0, score=0, done=False)
    assert graded(REFUSED, removing("chat", "notes")).done


def test_a_service_the_call_could_not_remove_is_not_removed() -> None:
    result = json.dumps([{"name": "chat", "removed": True}, KEPT])
    grade = graded(result, grader=Grader([Service(name="chat"), Service(name="clock")]))
    assert grade == Grade(removed=1 / 2, score=1 / 2, done=False)
