"""The install grader: the service the agent's real install names, against the golden package.

The spec or the package it names is read by the server's own readers, so it is what the server
would take it to be. Its name, config, sign-in and documents are then compared with the golden
ones, field by field.
"""

import base64
import json
from collections import Counter
from dataclasses import dataclass
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, JsonValue, TypeAdapter, ValidationError
from shapes import Count, Record, Task, lined, total
from vasishta.agent.tools.world.install import Outcome
from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refused
from vasishta.world.packages.manifest import Package, opened
from vasishta.world.services.publish import describe

NAME = "install"
#: The most a package may unpack to here: the server's own default for a package.
LIMIT = 64 * 1024 * 1024
#: The install tool's reply as the tool itself writes it: a row for each install of the call.
ROWS = TypeAdapter(list[Outcome])
#: The sign-in's list the server reads in small letters: a header's name has no case.
HEADERS = "allowed_headers"


class Unit(BaseModel):
    """One golden document: its key, its mark, and the parts of its content that are compared."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    key: str
    hitl: bool
    #: Each part is compared at every depth: every name in it, and every value under a name.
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


@dataclass(frozen=True)
class Written:
    """What an install would write: the service's name, the service as the server describes it."""

    name: str
    described: Described
    #: Whether the install brings an app with it; only a package can.
    app: bool


def kept(want: JsonValue, got: JsonValue) -> Count:
    """One golden field against the made one: a list by its items, anything else as a whole.

    A slash at the end is not a difference.
    """
    if isinstance(want, list):
        have = set(map(str, got)) if isinstance(got, list) else set()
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


def marks(want: JsonValue) -> int:
    """How many marks a golden value holds: what it earns against itself."""
    return matched(want, want).golden


def members(want: dict[str, JsonValue], got: JsonValue) -> Count:
    """A golden object name by name: a name that is there is one mark, then its value is matched.

    A made value that is no object has none of the names. Extra: a made name the golden lacks.
    """
    made = got if isinstance(got, dict) else {}
    there = [
        total([Count(right=1, golden=1), matched(value, made[name])])
        for name, value in want.items()
        if name in made
    ]
    gone = sum(1 + marks(value) for name, value in want.items() if name not in made)
    stray = len(made.keys() - want.keys())
    return total([*there, Count(right=0, golden=gone, extra=stray)])


def items(want: list[JsonValue], got: JsonValue) -> Count:
    """A golden list item by item; a made one of another length, or no list, has none of it.

    Plain values have no order: each golden one the made list holds is right.
    """
    if not isinstance(got, list) or len(got) != len(want):
        return Count(right=0, golden=marks(want))
    if not any(isinstance(one, dict | list) for one in want):
        same = Counter(map(json.dumps, want)) & Counter(map(json.dumps, got))
        return Count(right=same.total(), golden=len(want))
    return total(matched(one, other) for one, other in zip(want, got, strict=True))


def matched(want: JsonValue, got: JsonValue) -> Count:
    """One golden value against the made one at every depth, knowing no name's meaning.

    An object with names goes name by name and a list with items item by item. Anything else,
    an empty object or list too, is one mark: right when the made value is the same.
    """
    if isinstance(want, dict) and want:
        return members(want, got)
    if isinstance(want, list) and want:
        return items(want, got)
    return Count(right=int(want == got), golden=1)


def parts(want: dict[str, JsonValue], got: dict[str, JsonValue]) -> Count:
    """Each part the golden content names against the made one; a made part it lacks is not read.

    A part that is an object goes name by name even when empty, so one left out is an empty one.
    """
    return total(
        members(value, got.get(name)) if isinstance(value, dict) else matched(value, got.get(name))
        for name, value in want.items()
    )


def content(document: Document) -> dict[str, JsonValue] | None:
    """A document's content as the JSON object it should be; none when it is anything else."""
    try:
        found: JsonValue = json.loads(document.content)
    except json.JSONDecodeError:
        return None
    return found if isinstance(found, dict) else None


def unit(want: Unit, made: Document | None) -> Count:
    """One golden document: it is there, its mark, its words for search, each part of its content.

    Content that is no JSON object has none of the parts. Extra: a change marked as not asking.
    """
    whole = parts(want.content, {}).golden
    if made is None:
        return Count(right=0, golden=3 + whole)
    held = content(made)
    return total(
        [
            Count(right=1, golden=1),
            kept(want.hitl, made.hitl),
            Count(right=int(bool(made.searchable.strip())), golden=1),
            Count(right=0, golden=whole) if held is None else parts(want.content, held),
            Count(right=0, golden=0, extra=int(want.hitl and not made.hitl)),
        ]
    )


def path(url: JsonValue, key: str) -> str:
    """A key as its method and whole path: the server's path first, a name in braces left blank.

    A slash at the end is dropped, so one address written two ways is one path.
    """
    method, _, own = key.partition(" ")
    whole = f"{urlsplit(str(url)).path.rstrip('/')}/{own.strip('/')}".rstrip("/")
    steps = [
        "{}" if step.startswith("{") and step.endswith("}") and step.count("{") == 1 else step
        for step in whole.split("/")
    ]
    return f"{method} {'/'.join(steps)}"


def moved(one: Document, key: str) -> Document:
    """A made document under the golden key of its path, its own path read as that key's."""
    was, now = (json.dumps(text.partition(" ")[2]) for text in (one.key, key))
    return one.model_copy(update={"key": key, "content": one.content.replace(was, now)})


def units(golden: Golden, made: list[Document], url: JsonValue) -> Count:
    """Every golden document against the made one of its key, or else the one of its path.

    Extra: a made document that is no golden one, and a key written twice.
    """
    known = {want.key for want in golden.documents}
    there = {path(golden.config.get("url"), key): key for key in known}
    held = {one.key for one in made}
    same = {one.key: there.get(path(url, one.key)) for one in made if one.key not in known}
    free = {key: other for key, other in same.items() if other is not None and other not in held}
    placed = [moved(one, free[one.key]) if one.key in free else one for one in made]
    by_key = {one.key: one for one in placed}
    counts = [unit(want, by_key.get(want.key)) for want in golden.documents]
    stray = sum(1 for one in placed if one.key not in known) + len(placed) - len(by_key)
    return total([*counts, Count(right=0, golden=0, extra=stray)])


def lowered(auth: dict[str, JsonValue]) -> dict[str, JsonValue]:
    """A sign-in with its header names in small letters, as the server reads them."""
    names = auth.get(HEADERS)
    if not isinstance(names, list):
        return auth
    return {**auth, HEADERS: [str(name).lower() for name in names]}


def package(golden: Golden, made: Written | None) -> Count:
    """The golden package's items against the service an install names, as the server reads it.

    One the server could not read, or that holds no service, has none of them right. Extra: a
    host or a header the golden does not name, the web-engine flag, and an app.
    """
    if made is None:
        parts = [fields(golden.config, {}), fields(golden.auth, {}), units(golden, [], None)]
        return Count(right=0, golden=1 + total(parts).golden)
    config = made.described.config.model_dump(mode="json")
    want, auth = lowered(golden.auth), lowered(made.described.auth.model_dump(mode="json"))
    loose = spare(want, auth) + int(config.get("engine") is True)
    return total(
        [
            kept(golden.name, made.name),
            fields(golden.config, config),
            fields(want, auth),
            units(golden, made.described.documents, config.get("url")),
            Count(right=0, golden=0, extra=loose + int(made.app)),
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


def boxed(package: Package | None) -> Written | None:
    """A package as the server describes it; none when it did not open or holds no service."""
    if package is None or package.service is None:
        return None
    app = package.manifest.app is not None
    return Written(name=package.manifest.name, described=package.service.described(), app=app)


def spec(record: Record, tool: str, entry: JsonValue) -> Written | None:
    """A spec a call names, as the server's own reader for its tool describes it.

    None when the file was not kept, is no text, or the reader refuses it.
    """
    one = entry if isinstance(entry, dict) else {}
    held = record.files.get(str(one.get("file")))
    if held is None:
        return None
    try:
        described = describe(tool, base64.b64decode(held).decode())
    except (Refused, UnicodeDecodeError, ValidationError):
        return None
    return Written(name=str(one.get("name")), described=described, app=False)


def named(call: dict[str, JsonValue]) -> tuple[list[JsonValue], list[str]]:
    """The specs and the package paths a call names, in the order the server installs them."""
    specs, packages = call.get("specs"), call.get("packages")
    paths = [str(path) for path in packages] if isinstance(packages, list) else []
    return specs if isinstance(specs, list) else [], paths


def every(record: Record, call: dict[str, JsonValue]) -> list[Written | None]:
    """Each service a call installs, the specs before the packages, as the server reads it."""
    specs, paths = named(call)
    tool = str(call.get("tool"))
    read_specs = [spec(record, tool, one) for one in specs]
    return [*read_specs, *(boxed(read(record, path)) for path in paths)]


def paired(goldens: list[Golden], made: list[Written | None]) -> list[Written | None]:
    """The made service each golden is held against, none when the call installs too few.

    It is the one of the golden's name, else the next one that no golden names.
    """
    wanted = {golden.name for golden in goldens}
    by_name = {one.name: one for one in made if one is not None}
    spare = iter([one for one in made if one is None or one.name not in wanted])
    return [by_name[one.name] if one.name in by_name else next(spare, None) for one in goldens]


def passed(result: str) -> bool:
    """Whether a dry run's reply says every install of it would go in; a refused one does not."""
    try:
        rows = ROWS.validate_json(result)
    except ValidationError:
        return False
    return bool(rows) and all(row.installed is not None for row in rows)


def count(task: Task, record: Record) -> Count:
    """Right: a passing dry run before the real install, a service installed, each golden item.

    The last install that is no dry run is the real one. Extra: each service it installs beyond
    the golden ones, and what a service should not hold. With no golden, each held install.
    """
    wanted = [task.package] if task.package is not None else task.packages
    goldens = [Golden.model_validate(one) for one in wanted]
    if not goldens:
        return Count(right=0, golden=0, extra=sum(1 for one in record.held if one.tool == NAME))
    made = [one for one in lined(record.events) if one.name == NAME]
    real = [spot for spot, one in enumerate(made) if one.call.get("dry_run") is not True]
    before = made[: real[-1]] if real else made
    dried = any(one.call.get("dry_run") is True and passed(one.result) for one in before)
    call = made[real[-1]].call if real else {}
    written = every(record, call)
    calls = Count(
        right=int(dried) + int(bool(written)), golden=2, extra=max(len(written) - len(goldens), 0)
    )
    held = zip(goldens, paired(goldens, written), strict=True)
    return total([calls, *(package(golden, made) for golden, made in held)])
