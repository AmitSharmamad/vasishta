"""The chain walk on a small record: a change citing a result whose call cites the user's words."""

import csv
import json
from pathlib import Path

import harness.trace
from harness.report import chains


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
