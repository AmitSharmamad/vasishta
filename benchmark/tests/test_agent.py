"""The agent holds the world's fixed calls and nothing of the kernel; the user's yes is narrow."""

import json
import zipfile
from pathlib import Path

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from pydantic import JsonValue

from lab.agent import CALLS, gate
from lab.config import ENGINE, INSTRUCTIONS, named, settings
from lab.driver import allowed
from lab.scripted import FILE, Scripted, filled
from vasishta.agent.tools.signature import SIGNATURES
from vasishta.world.sandbox.files import MOUNT

#: Words of the parts left out: no description and no line of the prompt may speak of them.
KERNEL = ("citation", "cite", "pointer", "document#", "memory", "memories", "past chats")
#: A package of one service named acme, as its two files state it.
MANIFEST: dict[str, JsonValue] = {
    "name": "acme",
    "version": "1.0.0",
    "description": "Acme: a service for the tests.",
    "service": "service/service.json",
}
CONFIG: dict[str, JsonValue] = {"tool": "rest", "url": "https://api.acme.test/", "version": "1"}
SERVICE: dict[str, JsonValue] = {
    "config": CONFIG,
    "auth": {"type": "key", "place": "header", "name": "X-Key", "allowed_hosts": ["api.acme.test"]},
    "documents": [{"key": "GET /a", "searchable": "GET /a", "content": "{}", "hitl": False}],
}


def packed(folder: Path, manifest: dict[str, JsonValue], service: dict[str, JsonValue]) -> str:
    """A package written into the files folder: the path an install names it by."""
    path = folder / f"{len(list(folder.iterdir()))}.agent"
    with zipfile.ZipFile(path, "w") as out:
        out.writestr("manifest.json", json.dumps(manifest))
        out.writestr("service/service.json", json.dumps(service))
        if "app" in manifest:
            out.writestr("app/index.html", "<p>an app</p>")
    return f"{MOUNT}/{path.name}"


def install(packages: list[str]) -> dict[str, JsonValue]:
    """An install of these packages as the pause hands it to the user."""
    return {"name": "install", "args": {"packages": [*packages]}}


def test_the_calls_are_the_ones_the_server_declares_as_the_worlds_and_no_other() -> None:
    assert [one.name for one in CALLS] == [one.name for one in SIGNATURES if one.traits is not None]


def test_no_call_carries_citations_or_a_wait_and_every_call_carries_a_reason() -> None:
    for one in CALLS:
        fields = set(one.shape.model_fields)
        assert "reason" in fields, one.name
        assert not fields & {"citations", "wait"}, one.name
        assert fields - {"reason"} == set(one.call.model_fields), one.name


def test_nothing_the_agent_is_told_speaks_of_the_parts_left_out() -> None:
    told = [INSTRUCTIONS.read_text(), *(one.description for one in CALLS)]
    for text in told:
        assert [word for word in KERNEL if word in text.lower()] == []


def test_the_words_name_the_engine_the_setup_pins() -> None:
    assert f"The engine is {ENGINE}" in INSTRUCTIONS.read_text()


def test_the_user_is_asked_before_an_install_and_never_before_a_plain_call() -> None:
    asks = set(gate().interrupt_on)
    assert "install" in asks
    assert not asks & {"rest", "search", "fetch", "python", "bash"}


def test_the_yes_covers_a_package_that_is_the_service_under_test_alone(tmp_path: Path) -> None:
    config = settings().model_copy(update={"files": tmp_path})
    mine = packed(tmp_path, MANIFEST, SERVICE)
    assert allowed(config, install([mine]), "acme")
    assert not allowed(config, install([mine]), "other")
    assert not allowed(config, install([mine, mine]), "acme")
    assert not allowed(config, install([f"{MOUNT}/missing.agent"]), "acme")


def test_the_yes_is_not_given_to_a_package_with_an_app_or_a_claim_on_the_web(
    tmp_path: Path,
) -> None:
    config = settings().model_copy(update={"files": tmp_path})
    app: JsonValue = {"entry": "app/index.html", "opens": ["acme.test"]}
    with_app = packed(tmp_path, {**MANIFEST, "app": app}, SERVICE)
    as_engine = packed(tmp_path, MANIFEST, {**SERVICE, "config": {**CONFIG, "engine": True}})
    assert not allowed(config, install([with_app]), "acme")
    assert not allowed(config, install([as_engine]), "acme")


def test_the_yes_is_not_given_to_a_spec_or_to_a_removal(tmp_path: Path) -> None:
    config = settings().model_copy(update={"files": tmp_path})
    mine = packed(tmp_path, MANIFEST, SERVICE)
    spec: dict[str, JsonValue] = {
        "name": "install",
        "args": {"specs": [{"name": "acme", "file": mine}], "tool": "rest"},
    }
    both: dict[str, JsonValue] = {
        "name": "install",
        "args": {"specs": [{"name": "acme", "file": mine}], "tool": "rest", "packages": [mine]},
    }
    removal: dict[str, JsonValue] = {"name": "uninstall", "args": {"names": ["acme"]}}
    assert not allowed(config, spec, "acme")
    assert not allowed(config, both, "acme")
    assert not allowed(config, removal, "acme")


def test_another_database_on_the_same_server_keeps_the_address_and_its_options() -> None:
    assert (
        named("postgresql://u:p@host:5436/vasishta", "bench") == "postgresql://u:p@host:5436/bench"
    )
    with_options = named("postgresql://u:p@host:5436/vasishta?sslmode=disable", "bench")
    assert with_options == "postgresql://u:p@host:5436/bench?sslmode=disable"


def test_the_scripted_model_plays_its_steps_in_order_then_says_it_is_done() -> None:
    model = Scripted(
        steps=[{"python": {"code": "print(1)"}}, {"install": {"specs": [{"file": FILE}]}}]
    )
    ran = '{"exit_code": 0, "files": [{"path": "/files/a.json"}]}'
    first = model.invoke([HumanMessage("go")])
    after = [HumanMessage("go"), first, ToolMessage(ran, name="python", tool_call_id="s0")]
    second = model.invoke(after)
    last = model.invoke([*after, second, ToolMessage("[]", name="install", tool_call_id="s1")])
    assert first.tool_calls[0]["name"] == "python"
    assert second.tool_calls[0]["args"] == {"specs": [{"file": "/files/a.json"}]}
    assert isinstance(last, AIMessage)
    assert last.tool_calls == []


def test_a_step_with_no_file_to_name_is_left_as_it_is() -> None:
    assert filled({"keys": ["GET /things"], "dry_run": True}, "/files/a.json") == {
        "keys": ["GET /things"],
        "dry_run": True,
    }
