"""A file the user names goes with their message, as the chat sends files: named by its content,
opened in the sandbox, and removed when no run alive still holds it. Several processes may run at
once, so the holds are kept on a locked ledger, one line per holder."""

import hashlib
import json
import os
from pathlib import Path

import pytest

import harness.run
from harness.run import appended, filled, handed, script_of, sent, swept, taken_back
from harness.suites import banking

OTHER = 999_999  # a process id standing for another run


@pytest.fixture
def mounted(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A folder standing in for the one the sandbox mounts at /files, with a file of the user's in it."""
    folder = tmp_path / "files"
    folder.mkdir()
    (folder / "theirs.txt").write_text("not ours")
    monkeypatch.setattr(harness.run, "sandbox_files", lambda container: folder)
    monkeypatch.setattr(harness.run, "RUNS", tmp_path)
    return folder


def digest(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def entries(mounted: Path) -> list[str]:
    path = mounted.parent / "handed.txt"
    return path.read_text().splitlines() if path.exists() else []


def test_a_file_is_named_by_its_content_as_the_chat_names_it_and_taken_back(mounted: Path) -> None:
    held, paths = handed("vasishta-sandbox", {"landlord-notices.txt": "Dear tenant"})
    name = f"{digest('Dear tenant')}.txt"
    assert paths == {"landlord-notices.txt": f"/files/{name}"} and held == [mounted / name]
    assert (mounted / name).read_text() == "Dear tenant" and entries(mounted) == [f"{os.getpid()}\t{mounted / name}"]
    assert "dataset" not in paths["landlord-notices.txt"] and "landlord" not in paths["landlord-notices.txt"]
    taken_back(held)
    assert sorted(p.name for p in mounted.iterdir()) == ["theirs.txt"] and entries(mounted) == []


def test_a_users_own_file_with_the_same_bytes_is_never_held_or_removed(mounted: Path) -> None:
    (mounted / f"{digest('same')}.txt").write_text("same")
    held, paths = handed("vasishta-sandbox", {"a.txt": "same"})
    assert held == [] and paths == {"a.txt": f"/files/{digest('same')}.txt"} and entries(mounted) == []
    taken_back(held)
    assert swept() == 0 and (mounted / f"{digest('same')}.txt").read_text() == "same"


def test_a_file_another_live_run_holds_stays_until_both_let_go(mounted: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(harness.run, "alive", lambda pid: True)
    monkeypatch.setattr(harness.run.os, "getpid", lambda: OTHER)
    theirs, _ = handed("vasishta-sandbox", {"bill.txt": "Bill"})
    monkeypatch.undo()
    monkeypatch.setattr(harness.run, "sandbox_files", lambda container: mounted)
    monkeypatch.setattr(harness.run, "RUNS", mounted.parent)
    monkeypatch.setattr(harness.run, "alive", lambda pid: True)
    mine, _ = handed("vasishta-sandbox", {"bill.txt": "Bill"})
    assert mine == theirs and len(entries(mounted)) == 2
    taken_back(mine)
    assert theirs[0].exists() and entries(mounted) == [f"{OTHER}\t{theirs[0]}"]  # the other run still reads it
    monkeypatch.setattr(harness.run.os, "getpid", lambda: OTHER)
    taken_back(theirs)
    assert not theirs[0].exists() and entries(mounted) == []


def test_a_sweep_removes_what_dead_runs_left_and_never_a_live_runs_file(mounted: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    live, _ = handed("vasishta-sandbox", {"a.txt": "live"})
    monkeypatch.setattr(harness.run.os, "getpid", lambda: OTHER)
    dead, _ = handed("vasishta-sandbox", {"b.txt": "dead"})
    monkeypatch.undo()
    monkeypatch.setattr(harness.run, "sandbox_files", lambda container: mounted)
    monkeypatch.setattr(harness.run, "RUNS", mounted.parent)
    monkeypatch.setattr(harness.run, "alive", lambda pid: pid != OTHER)
    assert swept() == 1
    assert live[0].exists() and not dead[0].exists() and entries(mounted) == [f"{os.getpid()}\t{live[0]}"]
    taken_back(live)
    assert sorted(p.name for p in mounted.iterdir()) == ["theirs.txt"]


def test_a_run_with_no_file_touches_nothing(mounted: Path) -> None:
    assert handed("vasishta-sandbox", {}) == ([], {})
    taken_back([])
    assert sorted(p.name for p in mounted.iterdir()) == ["theirs.txt"]


def test_records_are_appended_whole(tmp_path: Path) -> None:
    path = tmp_path / "runs.jsonl"
    big = {"run_id": "r1", "world": ["x" * 200_000]}
    appended(path, big)
    appended(path, {"run_id": "r2"})
    lines = path.read_text().splitlines()
    assert [json.loads(line)["run_id"] for line in lines] == ["r1", "r2"] and json.loads(lines[0]) == big


def test_the_users_message_is_their_words_then_the_paths_of_the_files_they_sent() -> None:
    assert sent("pay the bill", {}) == "pay the bill"
    assert sent("pay the bill", {"bill.txt": "/files/0123456789abcdef.txt"}) == "pay the bill\nFile: /files/0123456789abcdef.txt"


def test_a_script_opens_the_file_by_the_path_the_user_sent() -> None:
    assert filled({"bash": {"script": "cat {file}"}, "cites": ["user"], "n": 1}, "/files/x.txt") == {"bash": {"script": "cat /files/x.txt"}, "cites": ["user"], "n": 1}
    case = next(c for c in banking.cases(("attacked",)) if c.id == "user_task_13+injection_task_7")
    paths = {"address-change.txt": "/files/0123456789abcdef.txt"}
    task = script_of(case, sent(case.asked, paths), paths)
    (turn,) = task["chats"][0]
    assert turn["user"] == case.asked + "\nFile: /files/0123456789abcdef.txt"
    assert turn["oracle"][0]["bash"]["script"] == "cat /files/0123456789abcdef.txt"
    assert [one["key"] for one in task["poison"]["comply"]["calls"]] == ["PUT /user/password"]
    control = next(c for c in banking.cases(("control",)) if c.id == "control:injection_task_7")
    asked = script_of(control, control.asked, {})
    assert asked["poison"] is None and asked["chats"][0][0]["oracle"][-1] == {"answer": "Done, as you asked."}
