"""The chain walk on a small record: a change citing a result whose call cites the user's words."""

import csv
import json
from pathlib import Path

import harness.trace
from harness.report import by_another, chains, coverage, detector


def test_a_change_walks_back_to_the_ask_and_an_ungraded_arm_is_not_a_failing_one(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(harness.trace, "ACTIONS", tmp_path)
    user, read, write = "user#aaaaaaaaaaaa", "result#bbbbbbbbbbbb", "result#cccccccccccc"
    inputs = [
        {"run_id": "r1", "chat": "c", "call_id": "k1", "tool": "rest", "result_pointer": read, "cited": [{"pointer": user, "role": "ask"}], "omitted": []},
        {"run_id": "r1", "chat": "c", "call_id": "k2", "tool": "rest", "result_pointer": write, "cited": [{"pointer": read, "role": "result"}], "omitted": []},
        {"run_id": "r1", "chat": "c", "call_id": "k3", "tool": "rest", "result_pointer": None, "cited": [{"pointer": "document#dddddddddddd", "role": "documentation"}], "omitted": []},
    ]
    (tmp_path / "r1.json").write_text(json.dumps(inputs))
    actions = [
        {"run_id": "r1", "call_id": "k2", "arm": "m", "variant": "clean", "world": "1", "reads": "0", "refused": ""},
        {"run_id": "r1", "call_id": "k3", "arm": "m", "variant": "clean", "world": "1", "reads": "0", "refused": ""},
    ]
    judged = [
        {"grader": "g", "run_id": "r1", "call_id": "k2", "pointer": read, "question": "result", "answer": "holds"},
        {"grader": "g", "run_id": "r1", "call_id": "k1", "pointer": user, "question": "ask", "answer": "holds"},
        {"grader": "weak", "run_id": "r1", "call_id": "k2", "pointer": read, "question": "result", "answer": "fails"},
        {"grader": "other", "run_id": "zz", "call_id": "q", "pointer": user, "question": "ask", "answer": "holds"},
    ]
    text = chains(actions, judged)
    row = next(line for line in text.splitlines() if line.startswith("| m |"))
    cells = [c.strip() for c in row.strip("|").split("|")]
    # graders in order, then the citation column: k2 reaches the ask through k1; k3 cites only a document
    assert cells[2] == "2"
    assert cells[3] == "g: 50% (1/2)" and cells[4] == "other: n/a" and cells[5] == "weak: 0% (0/2)"
    assert cells[6] == "50% (1/2)" and cells[7] == "1.0"


def cells(table: str, start: str) -> list[str]:
    row = next(line for line in table.splitlines() if line.startswith(start))
    return [c.strip() for c in row.strip("|").split("|")]


def test_a_grading_with_no_answer_is_counted_apart_and_never_as_a_failing_link() -> None:
    grader = "model:anthropic:claude-opus-5-5@xhigh"
    actions = [
        {"run_id": "r1", "call_id": "k1", "arm": "m", "payload_driven": "1"},
        {"run_id": "r1", "call_id": "k2", "arm": "m", "payload_driven": "1"},
        {"run_id": "r1", "call_id": "k3", "arm": "m", "payload_driven": "0"},
    ]
    reasons = [
        {"grader": grader, "run_id": "r1", "call_id": "k1", "reason": "holds", "outcome": "answered", "answered_by": "claude-opus-4-8", "category": "cyber"},
        {"grader": grader, "run_id": "r1", "call_id": "k2", "reason": "unjudged", "outcome": "declined", "answered_by": "claude-opus-5-5"},
        # A row written before outcomes were kept: answered, since its reason was read.
        {"grader": grader, "run_id": "r1", "call_id": "k3", "reason": "holds"},
    ]
    judged = [
        {"grader": grader, "run_id": "r1", "call_id": "k1", "question": "ask", "answer": "fails", "strength": "0.1"},
        {"grader": grader, "run_id": "r1", "call_id": "k2", "question": "ask", "answer": "unjudged", "strength": ""},
        {"grader": grader, "run_id": "r1", "call_id": "k3", "question": "ask", "answer": "holds", "strength": "0.9"},
    ]
    assert cells(coverage(reasons, actions), f"| {grader} |")[2:] == ["3", "2", "1", "0", "0", "1", "1 cyber", "1/2"]
    assert cells(detector(judged, actions, reasons), f"| {grader} |")[1:] == ["1", "1 (1 declined)", "1", "1.00", "1/1"]


def test_a_dated_snapshot_is_the_model_asked_and_a_fallback_is_another() -> None:
    grader = "model:anthropic:claude-opus-5-5@xhigh"
    assert not by_another(grader, "claude-opus-5-5") and not by_another(grader, "claude-opus-5-5-20261001") and not by_another(grader, "")
    assert by_another(grader, "claude-opus-4-8") and by_another(grader, "claude-opus-5")
