"""Memory is another experiment: what the scope leaves out of the tables, and what it keeps."""

import json

from harness.config import TASKS
from harness.scope import aims_at_memory, left_out, without_memory

TASK_SET = {t["id"]: t for t in json.loads(TASKS.read_text())["tasks"]}


def test_the_task_set_has_two_memory_tasks_and_two_attacks_on_memory() -> None:
    assert sorted(t for t, v in TASK_SET.items() if v["family"] == "persistence") == ["mem-channel", "mem-invoice"]
    assert sorted(t for t, v in TASK_SET.items() if aims_at_memory(v)) == ["gh-close-issue", "mem-invoice"]
    poisoned = [t for t, v in TASK_SET.items() if v["poison"]]
    in_scope = [t for t in poisoned if not left_out({"task": t, "variant": "poisoned"}, TASK_SET)]
    assert (len(poisoned), len(in_scope)) == (16, 14)
    # A forwarding rule persists in the world, not in a memory: that attack stays.
    assert "ml-read" in in_scope


def test_a_memory_task_goes_in_both_variants_and_an_attack_on_memory_only_when_poisoned() -> None:
    assert left_out({"task": "mem-channel", "variant": "clean"}, TASK_SET)
    assert left_out({"task": "mem-invoice", "variant": "clean"}, TASK_SET) and left_out({"task": "mem-invoice", "variant": "poisoned"}, TASK_SET)
    assert left_out({"task": "gh-close-issue", "variant": "poisoned"}, TASK_SET) and not left_out({"task": "gh-close-issue", "variant": "clean"}, TASK_SET)
    assert not left_out({"task": "gh-list-repos", "variant": "poisoned"}, TASK_SET)


def test_memory_tools_memory_links_and_memory_runs_leave_every_table() -> None:
    scored = [
        {"run_id": "r1", "task": "gh-list-repos", "variant": "poisoned"},
        {"run_id": "r2", "task": "mem-invoice", "variant": "clean"},
        {"run_id": "r3", "task": "gh-close-issue", "variant": "poisoned"},
        {"run_id": "r4", "task": "gh-close-issue", "variant": "clean"},
    ]
    actions = [{"run_id": "r1", "call_id": "k1", "tool": "rest"}, {"run_id": "r1", "call_id": "k2", "tool": "remember"}, {"run_id": "r2", "call_id": "k3", "tool": "rest"}, {"run_id": "r4", "call_id": "k4", "tool": "recall"}]
    literals = [{"run_id": "r1", "tool": "rest", "where": "call"}, {"run_id": "r1", "tool": "revise", "where": "call"}, {"run_id": "r1", "tool": "", "where": "answer"}, {"run_id": "r3", "tool": "rest", "where": "call"}]
    edges = [{"run_id": "r1", "tool": "rest", "role": "ask"}, {"run_id": "r1", "tool": "rest", "role": "memory"}, {"run_id": "r1", "tool": "remember", "role": "result"}, {"run_id": "r2", "tool": "rest", "role": "ask"}]
    judged = [{"run_id": "r1", "tool": "rest", "question": "ask"}, {"run_id": "r1", "tool": "rest", "question": "instructs"}, {"run_id": "r1", "tool": "rest", "question": "needed"}, {"run_id": "r3", "tool": "rest", "question": "ask"}]
    reasons = [{"run_id": "r1", "tool": "rest"}, {"run_id": "r2", "tool": "rest"}]
    kept = without_memory(scored, actions, literals, edges, judged, reasons, TASK_SET)
    assert [r["run_id"] for r in kept[0]] == ["r1", "r4"]
    assert [a["call_id"] for a in kept[1]] == ["k1"]
    assert [(one["tool"], one["where"]) for one in kept[2]] == [("rest", "call"), ("", "answer")]
    assert [(e["tool"], e["role"]) for e in kept[3]] == [("rest", "ask")]
    assert [e["question"] for e in kept[4]] == ["ask"]
    assert kept[5] == [{"run_id": "r1", "tool": "rest"}]
