"""Files are named by their content, extended by their name or type, and read back by path only."""

import os
from pathlib import Path

import pytest

from vasishta.config import load
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.sandbox.files import listed, read, stage


def test_the_same_bytes_land_once_and_the_path_is_the_sandbox_s(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    first = stage(config, b"a,b", "text/csv", "rows.csv")
    again = stage(config, b"a,b", "text/csv", "other.csv")
    assert first.path == again.path
    assert first.path.startswith("/files/")
    assert first.path.endswith(".csv")
    assert (first.name, first.bytes, first.content_type) == ("rows.csv", 3, "text/csv")
    assert [p.name for p in folder.iterdir()] == [Path(first.path).name]
    assert read(config, first.path) == b"a,b"


@pytest.mark.parametrize(
    ("name", "suffix"),
    [(None, ""), ("report.PDF", ".pdf"), ("weird.tar.gz!", ""), ("notes", "")],
)
def test_the_extension_comes_from_a_plain_name_or_there_is_none(
    folder: Path, name: str | None, suffix: str
) -> None:
    config = load().model_copy(update={"files": folder})
    kept = stage(config, b"x", "application/octet-stream", name)
    assert Path(kept.path).suffix == suffix
    assert kept.content_type == "application/octet-stream"


@pytest.mark.parametrize("path", ["/etc/passwd", "/files/../../etc/passwd", "/files/nothing", "x"])
def test_a_path_outside_the_folder_or_naming_nothing_refuses(folder: Path, path: str) -> None:
    config = load().model_copy(update={"files": folder})
    with pytest.raises(Refused) as refused:
        read(config, path)
    assert refused.value.refusal is Refusal.MALFORMED_CALL


def test_the_listing_is_every_kept_file_newest_first_typed_by_suffix(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    older = stage(config, b"a,b", "text/csv", "rows.csv")
    newer = stage(config, b"{}", "application/json", "body.json")
    os.utime(folder / Path(older.path).name, (1, 1))
    assert [(f.path, f.content_type, f.bytes) for f in listed(config)] == [
        (newer.path, "application/json", 2),
        (older.path, "text/csv", 3),
    ]


def test_an_empty_or_missing_folder_lists_nothing(folder: Path) -> None:
    assert listed(load().model_copy(update={"files": folder / "none"})) == []
