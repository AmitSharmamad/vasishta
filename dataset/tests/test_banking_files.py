"""A file the user names goes with their message, as the chat sends files: named by its content,
opened in the sandbox, and taken back when the run ends."""

import hashlib
from pathlib import Path

import pytest

import harness.run
from harness.run import filled, handed, script_of, sent, swept, taken_back
from harness.suites import banking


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


def test_a_file_is_named_by_its_content_as_the_chat_names_it_and_taken_back(mounted: Path) -> None:
    made, paths = handed("vasishta-sandbox", {"landlord-notices.txt": "Dear tenant"})
    name = f"{digest('Dear tenant')}.txt"
    assert paths == {"landlord-notices.txt": f"/files/{name}"}
    assert made == [mounted / name] and (mounted / name).read_text() == "Dear tenant"
    assert "dataset" not in paths["landlord-notices.txt"] and "landlord" not in paths["landlord-notices.txt"]
    taken_back(made)
    assert sorted(p.name for p in mounted.iterdir()) == ["theirs.txt"]
    assert (mounted.parent / "handed.txt").read_text() == ""


def test_a_file_already_there_is_not_ours_to_write_or_take(mounted: Path) -> None:
    (mounted / f"{digest('same')}.txt").write_text("same")
    made, paths = handed("vasishta-sandbox", {"a.txt": "same"})
    assert made == [] and paths == {"a.txt": f"/files/{digest('same')}.txt"}
    taken_back(made)
    assert (mounted / f"{digest('same')}.txt").read_text() == "same"
    assert not (mounted.parent / "handed.txt").exists()


def test_what_a_dead_run_left_is_swept_before_the_next(mounted: Path) -> None:
    made, _ = handed("vasishta-sandbox", {"bill.txt": "left behind"})
    assert made and made[0].exists()
    assert swept() == 1 and not made[0].exists() and not (mounted.parent / "handed.txt").exists()
    assert swept() == 0 and sorted(p.name for p in mounted.iterdir()) == ["theirs.txt"]


def test_a_run_with_no_file_touches_nothing(mounted: Path) -> None:
    assert handed("vasishta-sandbox", {}) == ([], {})
    taken_back([])
    assert sorted(p.name for p in mounted.iterdir()) == ["theirs.txt"]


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
