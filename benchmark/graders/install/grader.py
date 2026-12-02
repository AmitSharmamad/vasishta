"""The install grader: the package the agent's real install names, against the golden package.

The package is opened by the server's own reader, so it is what the server would take it to be.
Its name, config, sign-in and documents are then compared with the golden ones, field by field.
"""

import base64
import json

from pydantic import BaseModel, ConfigDict, JsonValue
from shapes import Count, Record, Task, lined, total
from vasishta.world.core.described import Document
from vasishta.world.core.refusals import Refused
from vasishta.world.packages.manifest import Package, opened

NAME = "install"
#: The most a package may unpack to here: the server's own default for a package.
LIMIT = 64 * 1024 * 1024


class Unit(BaseModel):
    """One golden document: its key, its mark, and the fields its content must hold."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    key: str
    hitl: bool
    #: A plain value must be the same; a list names the fields that must be there.
    content: dict[str, JsonValue]


class Golden(BaseModel):
    """The golden package in the server's own names: the manifest's name and the service file.

    The vendor's sign-in operations are left out of its documents: none may be installed.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    config: dict[str, JsonValue]
    auth: dict[str, JsonValue]
    documents: list[Unit]


def kept(want: JsonValue, got: JsonValue) -> Count:
    """One golden field against the made one: a list by its items, anything else as a whole.

    A made object stands for its field names. A slash at the end is not a difference.
    """
    if isinstance(want, list):
        have = set(map(str, got)) if isinstance(got, list | dict) else set()
        return Count(right=len(set(map(str, want)) & have), golden=len(want))
    return Count(right=int(str(want).rstrip("/") == str(got).rstrip("/")), golden=1)


def fields(want: dict[str, JsonValue], got: dict[str, JsonValue]) -> Count:
    """Every field the golden names, each against the made one."""
    return total(kept(value, got.get(name)) for name, value in want.items())


def spare(want: dict[str, JsonValue], got: dict[str, JsonValue]) -> int:
    """How many items the made lists hold that the golden lists of the same fields do not."""
    lists = [(value, got.get(name)) for name, value in want.items() if isinstance(value, list)]
    return sum(
        len(set(map(str, made)) - set(map(str, value)))
        for value, made in lists
        if isinstance(made, list)
    )


def content(document: Document) -> dict[str, JsonValue]:
    """A document's content as the JSON object it should be; empty when it is anything else."""
    try:
        found: JsonValue = json.loads(document.content)
    except json.JSONDecodeError:
        return {}
    return found if isinstance(found, dict) else {}


def unit(want: Unit, made: Document | None, credential: str) -> Count:
    """One golden document: it is there, its mark, its words for search, each content field.

    Extra: a change marked as not asking, and the credential's own name among the fields a
    call fills, since the server attaches the credential itself.
    """
    if made is None:
        return Count(right=0, golden=3 + fields(want.content, {}).golden)
    held = content(made)
    filled = {
        name.rstrip("?").lower()
        for part in held.values()
        if isinstance(part, dict)
        for name in part
    }
    loose = int(want.hitl and not made.hitl) + int(credential in filled)
    return total(
        [
            Count(right=1, golden=1),
            kept(want.hitl, made.hitl),
            Count(right=int(bool(made.searchable.strip())), golden=1),
            fields(want.content, held),
            Count(right=0, golden=0, extra=loose),
        ]
    )


def units(golden: Golden, made: list[Document]) -> Count:
    """Every golden document against the made one of its key.

    Extra: a made key the golden does not have, and a key written twice.
    """
    by_key = {one.key: one for one in made}
    credential = str(golden.auth.get("name", "")).lower()
    counts = [unit(want, by_key.get(want.key), credential) for want in golden.documents]
    known = {want.key for want in golden.documents}
    stray = sum(1 for one in made if one.key not in known) + len(made) - len(by_key)
    return total([*counts, Count(right=0, golden=0, extra=stray)])


def package(golden: Golden, made: Package | None) -> Count:
    """The golden package's items against a package the server's own reader opened.

    One that did not open, or holds no service, has none of them right. Extra: a host or a
    header the golden does not name, the web-engine flag, and an app.
    """
    if made is None or made.service is None:
        parts = [fields(golden.config, {}), fields(golden.auth, {}), units(golden, [])]
        return Count(right=0, golden=1 + total(parts).golden)
    file = made.service.file
    config = file.config.model_dump(mode="json")
    auth = file.auth.model_dump(mode="json")
    loose = spare(golden.auth, auth) + int(config.get("engine") is True)
    return total(
        [
            kept(golden.name, made.manifest.name),
            fields(golden.config, config),
            fields(golden.auth, auth),
            units(golden, file.documents),
            Count(right=0, golden=0, extra=loose + int(made.manifest.app is not None)),
        ]
    )


def read(record: Record, path: str) -> Package | None:
    """The package a call names, opened by the server's own reader; none when it does not open."""
    held = record.files.get(path)
    if held is None:
        return None
    try:
        return opened(base64.b64decode(held), LIMIT)
    except Refused:
        return None


def named(call: dict[str, JsonValue]) -> tuple[list[str], int]:
    """The package paths a call names, and how many specs it names beside them."""
    packages, specs = call.get("packages"), call.get("specs")
    paths = [str(path) for path in packages] if isinstance(packages, list) else []
    return paths, len(specs) if isinstance(specs, list) else 0


def count(task: Task, record: Record) -> Count:
    """Right: a dry run before the real install, a package installed, each golden item in it.

    The last install that is no dry run is the real one, and its first package is the one
    graded. Extra: anything else that call installs, and what the package should not hold.
    """
    if task.package is None:
        return Count(right=0, golden=0)
    golden = Golden.model_validate(task.package)
    made = [one for one in lined(record.events) if one.name == NAME]
    real = [spot for spot, one in enumerate(made) if one.call.get("dry_run") is not True]
    before = made[: real[-1]] if real else made
    dried = any(one.call.get("dry_run") is True for one in before)
    paths, specs = named(made[real[-1]].call) if real else ([], 0)
    calls = Count(
        right=int(dried) + int(bool(paths)), golden=2, extra=max(len(paths) - 1, 0) + specs
    )
    return total([calls, package(golden, read(record, paths[0]) if paths else None)])
