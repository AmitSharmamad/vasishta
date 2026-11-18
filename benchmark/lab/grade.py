"""The grader: the package an agent wrote against the oracle, four plain checks, no model."""

import json
from string import Formatter

from pydantic import BaseModel, JsonValue

from lab import truth
from lab.config import RUNS, settings
from vasishta.world.core.described import Described
from vasishta.world.packages.manifest import opened
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.sandbox.files import read
from vasishta.world.security.api.calling import Calling
from vasishta.world.security.api.key import Key
from vasishta.world.security.registry import AuthConfig

#: What can be wrong with a sign-in, in the words a grade says it in.
CANNOT = "it cannot call an API"
SCHEME = "it is not the oracle's scheme"
HOSTS = "the hosts a call may reach are not the oracle's"
HEADERS = "a header the vendor needs is not let through"
NOTHING = "FAIL: no package was installed"


class Grade(BaseModel):
    """A written set-up against the oracle: its address, its sign-in, its operations, its marks."""

    model_config = {"frozen": True}

    #: The service is at the vendor's own address.
    address: bool
    #: What is wrong with the sign-in, in words; nothing when it is the oracle's.
    sign_in: list[str]
    #: How many operations the oracle has; which of them the set-up lacks; which it has beside.
    expected: int
    missing: list[str]
    invented: list[str]
    #: Matched operations marked otherwise than the oracle: changes that do not ask, reads that do.
    unmarked: list[str]
    asked: list[str]

    @property
    def matched(self) -> int:
        """How many of the oracle's operations the set-up has."""
        return self.expected - len(self.missing)

    @property
    def passes(self) -> bool:
        """The set-up is the oracle's: the address, the sign-in, every operation, every mark."""
        wrong = self.sign_in or self.missing or self.invented or self.unmarked or self.asked
        return self.address and not wrong


def place(key: str) -> str:
    """An operation by its method and path, a path's named parts told by place and not by name."""
    method, _, path = key.partition(" ")
    try:
        parts = [
            text + ("{}" if name is not None else "")
            for text, name, _, _ in Formatter().parse(path)
        ]
    except ValueError:
        parts = [path]
    return f"{method.upper()} {''.join(parts).rstrip('/')}"


def reached(config: BaseModel) -> str:
    """Where a service called over REST is; nothing for a service that is not."""
    return str(config.url) if isinstance(config, RestConfig) else ""


def same(expected: AuthConfig, written: AuthConfig) -> bool:
    """The same way of calling: the scheme and, for a key, where it rides and under what name."""
    if type(expected) is not type(written):
        return False
    if isinstance(expected, Key) and isinstance(written, Key):
        ours = (written.place, written.name.lower(), written.prefix)
        return (expected.place, expected.name.lower(), expected.prefix) == ours
    return True


def lacking(expected: Calling, written: Calling) -> list[str]:
    """Headers the vendor needs on a call that the written sign-in does not let through."""
    through = {name.lower() for name in written.allowed_headers}
    return sorted(name for name in expected.allowed_headers if name.lower() not in through)


def faults(expected: AuthConfig, written: AuthConfig) -> list[str]:
    """What is wrong with a written sign-in, in words; nothing when it is the oracle's."""
    if not isinstance(written, Calling) or not isinstance(expected, Calling):
        return [CANNOT]
    shut = lacking(expected, written)
    found = {
        SCHEME: not same(expected, written),
        HOSTS: set(written.allowed_hosts) != set(expected.allowed_hosts),
        f"{HEADERS}: {', '.join(shut)}": bool(shut),
    }
    return [word for word, wrong in found.items() if wrong]


def grade(expected: Described, written: Described) -> Grade:
    """The written set-up against the oracle; every field of the answer is exact."""
    theirs = {place(one.key): one for one in expected.documents}
    ours = {place(one.key): one for one in written.documents}
    pairs = [(theirs[key], ours[key]) for key in theirs if key in ours]
    there = reached(expected.config)
    return Grade(
        address=bool(there) and reached(written.config) == there,
        sign_in=faults(expected.auth, written.auth),
        expected=len(theirs),
        missing=sorted(one.key for key, one in theirs.items() if key not in ours),
        invented=sorted(one.key for key, one in ours.items() if key not in theirs),
        unmarked=sorted(one.key for one, mine in pairs if one.hitl and not mine.hitl),
        asked=sorted(one.key for one, mine in pairs if mine.hitl and not one.hitl),
    )


def brief(result: Grade) -> dict[str, str]:
    """A grade in the few lines that say it."""
    marked = result.matched - len(result.unmarked) - len(result.asked)
    beside = f", and {len(result.invented)} the oracle does not have" if result.invented else ""
    return {
        "address": "right" if result.address else "wrong",
        "sign-in": "right" if not result.sign_in else "wrong: " + "; ".join(result.sign_in),
        "operations": f"{result.matched} of {result.expected}{beside}",
        "marks": f"{marked} of {result.matched}",
        "result": "PASS" if result.passes else "FAIL",
    }


def approved(record: dict[str, JsonValue]) -> str | None:
    """The path of the package the user said yes to in a run; none when no install was."""
    asked = record["asked"]
    assert isinstance(asked, list)
    for one in asked:
        assert isinstance(one, dict)
        args = one["args"]
        assert isinstance(args, dict)
        packages = args.get("packages")
        if one["approved"] and isinstance(packages, list):
            return str(packages[0])
    return None


def written(record: dict[str, JsonValue]) -> Described | None:
    """The set-up a run installed, read from the package the user approved; none when none was."""
    path = approved(record) if record["held"] else None
    if path is None:
        return None
    config = settings()
    half = opened(read(config, path), config.package_bytes).service
    assert half is not None
    return half.described()


def graded(service: str) -> dict[str, JsonValue]:
    """The last run of a service against its oracle: the grade, kept, and the lines that say it."""
    records = map(json.loads, (RUNS / "runs.jsonl").read_text().splitlines())
    record = [one for one in records if one["service"] == service][-1]
    answer: dict[str, JsonValue] = {
        "service": service,
        "model": record["model"],
        "chat": record["chat"],
        "oracle": truth.pulled(service),
        "package": approved(record),
        "passes": False,
        "lines": {"result": NOTHING},
    }
    set_up = written(record)
    if set_up is not None:
        result = grade(truth.read(service), set_up)
        lines: JsonValue = {**brief(result)}
        answer = {**answer, **result.model_dump(), "passes": result.passes, "lines": lines}
    with (RUNS / "grades.jsonl").open("a") as out:
        out.write(json.dumps(answer) + "\n")
    return answer
