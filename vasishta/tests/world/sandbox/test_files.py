"""Files are named by their content, extended by their name or type, and read back by path only."""

from pathlib import Path

import pytest

from vasishta.config import load
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.sandbox.files import read, stage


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
