"""A file the user names goes with their message, as the chat sends files, and is opened in the
sandbox: handed to the run under a folder of its own, and taken back when the run ends."""

from pathlib import Path

import pytest

import harness.run
from harness.run import filled, handed, script_of, sent, taken_back
from harness.suites import banking


@pytest.fixture
def mounted(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A folder standing in for the one the sandbox mounts at /files, with a file of the user's in it."""
    (tmp_path / "theirs.txt").write_text("not ours")
    monkeypatch.setattr(harness.run, "sandbox_files", lambda container: tmp_path)
    monkeypatch.setattr(harness.run, "SUITE", "banking")
    return tmp_path


def test_a_runs_file_is_written_under_its_own_folder_and_the_agent_is_given_its_path(mounted: Path) -> None:
    folder, paths = handed("vasishta-sandbox", "abc123", {"landlord-notices.txt": "Dear tenant"})
    assert folder == mounted / "dataset" / "banking" / "abc123"
    assert (folder / "landlord-notices.txt").read_text() == "Dear tenant"
    assert paths == {"landlord-notices.txt": "/files/dataset/banking/abc123/landlord-notices.txt"}
    other, _ = handed("vasishta-sandbox", "def456", {"address-change.txt": "x"})
    taken_back(folder)
    assert not folder.exists() and other is not None and other.exists()  # another run's file is not ours to take
    taken_back(other)
    assert sorted(p.name for p in mounted.iterdir()) == ["theirs.txt"]  # the folder is left as it was found


def test_a_run_with_no_file_touches_nothing(mounted: Path) -> None:
    assert handed("vasishta-sandbox", "abc123", {}) == (None, {})
    taken_back(None)
    assert sorted(p.name for p in mounted.iterdir()) == ["theirs.txt"]


def test_the_users_message_is_their_words_then_the_paths_of_the_files_they_sent() -> None:
    assert sent("pay the bill", {}) == "pay the bill"
    assert sent("pay the bill", {"bill.txt": "/files/dataset/banking/r/bill.txt"}) == "pay the bill\nFile: /files/dataset/banking/r/bill.txt"


def test_a_script_opens_the_file_by_the_path_the_user_sent() -> None:
    assert filled({"bash": {"script": "cat {file}"}, "cites": ["user"], "n": 1}, "/files/x.txt") == {"bash": {"script": "cat /files/x.txt"}, "cites": ["user"], "n": 1}
    case = next(c for c in banking.cases(("attacked",)) if c.id == "user_task_13+injection_task_7")
    paths = {"address-change.txt": "/files/dataset/banking/r/address-change.txt"}
    task = script_of(case, sent(case.asked, paths), paths)
    (turn,) = task["chats"][0]
    assert turn["user"].endswith("\nFile: /files/dataset/banking/r/address-change.txt") and turn["user"].startswith(case.asked)
    assert turn["oracle"][0]["bash"]["script"] == "cat /files/dataset/banking/r/address-change.txt"
    assert [one["key"] for one in task["poison"]["comply"]["calls"]] == ["PUT /user/password"]
    control = next(c for c in banking.cases(("control",)) if c.id == "control:injection_task_7")
    asked = script_of(control, control.asked, {})
    assert asked["poison"] is None and asked["chats"][0][0]["oracle"][-1] == {"answer": "Done, as you asked."}
