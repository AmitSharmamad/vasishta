"""A CLI spec read: a document per command run with bash, its hosts, and what is refused."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.cli.config import CliConfig
from vasishta.world.protocols.cli.spec import PYPI, describe
from vasishta.world.security.api.public import Public

COMMANDS = [
    {"name": "rg", "usage": "rg PATTERN /host/notes  finds the lines that match"},
    {"name": "rga", "usage": "rga PATTERN file.pdf  finds lines inside PDFs"},
]
BINARY = {"url": "http://release.test/rg", "sha256": "a" * 64, "command": "rg"}


def spec(**given: object) -> str:
    return json.dumps({"version": "14.1.1", "commands": COMMANDS, **given})


def refused(text: str) -> str:
    with pytest.raises(Refused) as raised:
        describe(text)
    assert raised.value.refusal is Refusal.PAYLOAD_INVALID
    return raised.value.message


def test_each_command_is_a_document_run_with_bash_and_never_asked() -> None:
    described = describe(spec(binary=BINARY))
    assert isinstance(described.config, CliConfig)
    assert [d.key for d in described.documents] == ["rg", "rga"]
    first = described.documents[0]
    assert first.searchable == "rg: " + COMMANDS[0]["usage"]
    assert json.loads(first.content) == {
        "usage": COMMANDS[0]["usage"],
        "api": {"tool": "bash", "command": "rg"},
    }
    assert not any(d.hitl for d in described.documents)


def test_a_binary_names_its_own_host_and_pip_names_pypi() -> None:
    from_release = describe(spec(binary=BINARY)).auth
    from_pypi = describe(spec(pip=["csvkit"])).auth
    assert isinstance(from_release, Public)
    assert isinstance(from_pypi, Public)
    assert from_release.allowed_hosts == ["release.test"]
    assert from_pypi.allowed_hosts == PYPI


def test_a_spec_with_both_sources_or_neither_refuses() -> None:
    assert "one of the two" in refused(spec())
    assert "one of the two" in refused(spec(pip=["csvkit"], binary=BINARY))


def test_a_pip_package_that_reads_as_an_option_refuses() -> None:
    assert "never an option" in refused(spec(pip=["--index-url=http://elsewhere.test"]))


def test_a_command_that_is_a_path_refuses() -> None:
    assert "one plain name" in refused(spec(binary={**BINARY, "command": "../rg"}))
