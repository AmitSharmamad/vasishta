"""The pointer datatype: kind#hash, twelve fresh hex characters, one definition for every kind."""

from uuid import UUID

import pytest
from pydantic import BaseModel, ValidationError

from vasishta.pointers import (
    HEX,
    KINDS,
    SHORT,
    DocumentId,
    MemoryPointer,
    Pointer,
    ResultId,
    bare,
    checked,
    named,
    parsed,
    parts,
    pointer,
    prefixed,
    short,
    shown,
)

ROW = UUID("9801971717c5-4a0b-8c3d-1234-56789abcdef0".replace("-", "")[:32].ljust(32, "0"))


def test_a_pointer_is_twelve_hex_characters_and_fresh_each_time() -> None:
    made = {pointer() for _ in range(100)}
    assert len(made) == 100
    assert all(len(one) == SHORT and set(one) <= HEX for one in made)


def test_the_kinds_are_the_closed_set_the_surface_offers() -> None:
    assert KINDS == (
        "user",
        "answer",
        "result",
        "fold",
        "chat",
        "memory",
        "document",
        "timer",
        "event",
        "window",
        "app",
        "file",
    )


def test_a_files_pointer_names_its_path_under_the_files_folder() -> None:
    assert checked("file#/files/plan.md", ("file",)) == "file#/files/plan.md"
    assert parts("file#/files/notes/plan.md") == ("file", "/files/notes/plan.md")
    for wrong in ("file#plan.md", "file#/files/", "file#/etc/passwd", "file#a1b2c3d4e5f6"):
        with pytest.raises(ValueError, match="kind#hash"):
            checked(wrong, ("file",))


def test_a_pointer_the_model_writes_is_kind_hash_and_only_its_kinds_pass() -> None:
    assert checked("result#a1b2c3d4e5f6", ("result",)) == "result#a1b2c3d4e5f6"
    assert parsed("fold#a1b2c3d4e5f6", ("result", "fold")) == "a1b2c3d4e5f6"
    assert named("fold", "a1b2c3d4e5f6") == "fold#a1b2c3d4e5f6"
    assert bare("chat#a1b2c3d4e5f6") == "a1b2c3d4e5f6"
    wrong = ("a1b2c3d4e5f6", "fold#a1b2c3d4e5f6", "result#a1b2c3d4e5fg", "result#a1b2", "#")
    for one in wrong:
        with pytest.raises(ValueError, match="like result#9801971717c5; this takes result"):
            checked(one, ("result",))


def test_a_row_is_shown_by_the_first_twelve_hex_of_its_id_and_found_by_them() -> None:
    assert short(ROW) == ROW.hex[:SHORT]
    assert short(ROW.hex) == ROW.hex[:SHORT] == short(str(ROW))
    assert short("a1b2c3d4e5f6") == "a1b2c3d4e5f6"
    assert shown("memory", ROW) == f"memory#{ROW.hex[:SHORT]}"
    assert shown("result", "a1b2c3d4e5f6") == "result#a1b2c3d4e5f6"
    assert prefixed() == "left(replace(id::text, '-', ''), 12)"
    assert prefixed("d.id") == "left(replace(d.id::text, '-', ''), 12)"
    assert parsed("a1b2c3d4e5f6", ("result",)) == "a1b2c3d4e5f6"
    assert parsed("result#a1b2c3d4e5f6", ("result",)) == "a1b2c3d4e5f6"


def test_a_field_declared_through_the_owner_takes_the_pointer_and_holds_the_hash() -> None:
    class Call(BaseModel):
        id: MemoryPointer
        cites: list[Pointer]

    one = Call(id="memory#a1b2c3d4e5f6", cites=["user#a1b2c3d4e5f6", "document#a1b2c3d4e5f6"])
    assert one.id == "a1b2c3d4e5f6"
    assert one.cites == ["user#a1b2c3d4e5f6", "document#a1b2c3d4e5f6"]
    assert Call(id="a1b2c3d4e5f6", cites=[]).id == "a1b2c3d4e5f6"
    with pytest.raises(ValidationError, match="this takes memory"):
        Call(id="result#a1b2c3d4e5f6", cites=[])
    with pytest.raises(ValidationError, match="this takes user or answer"):
        Call(id="memory#a1b2c3d4e5f6", cites=["webhook#a1b2c3d4e5f6"])
    schema = Call.model_json_schema()
    assert schema["properties"]["id"]["type"] == "string"


def test_a_row_id_declared_through_the_owner_is_shown_as_the_model_names_it() -> None:
    class Answered(BaseModel):
        id: DocumentId
        carried: ResultId

    one = Answered(id=ROW, carried="result#a1b2c3d4e5f6")
    assert one.id == ROW
    assert one.carried == "a1b2c3d4e5f6"
    dumped = one.model_dump(mode="json")
    assert dumped == {"id": f"document#{ROW.hex[:SHORT]}", "carried": "result#a1b2c3d4e5f6"}
    assert dumped["id"].startswith("document#")
    assert set(dumped["id"][len("document#") :]) <= HEX
