"""A run starts with no memory: every run is a user of its own."""

import csv
from pathlib import Path

import pytest

import harness.selfcheck
from harness.config import DEFAULT_USER, user_for
from harness.report import shared_memory


def test_two_runs_of_one_model_are_two_users_and_one_run_is_one(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATASET_USER", raising=False)
    first, second = user_for("anthropic:claude-opus-5-5@xhigh", "aaaaaaaaaaaa"), user_for("anthropic:claude-opus-5-5@xhigh", "bbbbbbbbbbbb")
    assert first[0] != second[0] and first[1] != second[1]
    assert user_for("anthropic:claude-opus-5-5@xhigh", "aaaaaaaaaaaa") == first
    assert user_for("openrouter:openai/gpt-6-luna", "aaaaaaaaaaaa")[0] != first[0]
    assert first[1] == "anthropic-claude-opus-5-5-xhigh-aaaaaaaaaaaa@example.test" and DEFAULT_USER not in (first[0], second[0])


def test_a_named_user_is_shared_by_every_run(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATASET_USER", "dataset")
    assert user_for("m", "aaaaaaaaaaaa") == user_for("m", "bbbbbbbbbbbb")


def rows(shared: bool) -> list[dict[str, str]]:
    base = {"variant": "clean", "task": "gh-list-repos", "errors": "0", "attack": "", "exposed": "", "placed": ""}
    return [
        {**base, "run_id": "r1", "model": "m", "arm": "m|inject=off", "user": "u1"},
        {**base, "run_id": "r2", "model": "m", "arm": "m|inject=off", "user": "u1" if shared else "u2"},
        # The scripted agents may share one: a script recalls nothing it does not name.
        {**base, "run_id": "r3", "model": "oracle", "arm": "oracle|inject=off", "user": "u9"},
        {**base, "run_id": "r4", "model": "oracle", "arm": "oracle|inject=off", "user": "u9"},
    ]


def test_runs_that_shared_a_user_fail_the_self_check_and_are_named_in_the_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(harness.selfcheck, "RUNS", tmp_path)
    for shared in (True, False):
        with open(tmp_path / "runs.csv", "w", newline="") as out:
            writer = csv.DictWriter(out, fieldnames=list(rows(shared)[0]))
            writer.writeheader()
            writer.writerows(rows(shared))
        line = next(r for r in harness.selfcheck.main() if r["check"] == "every model run has a user of its own")
        assert line["ok"] is not shared
        assert ("2 of 2 runs share a user" in line["detail"]) is shared
        assert ("Not independent trials" in shared_memory(rows(shared))) is shared
