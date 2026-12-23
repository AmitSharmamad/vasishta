"""The provider: a signature bound and invoked, the pause by traits, a whole turn through chat."""

import json
from dataclasses import replace
from uuid import UUID

import pytest
from langchain_anthropic import ChatAnthropic
from langchain_core.messages import AIMessage, HumanMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_ollama import ChatOllama
from langchain_openai import ChatOpenAI
from langchain_openrouter import ChatOpenRouter
from langgraph.checkpoint.memory import InMemorySaver
from pydantic import SecretStr

from tests.conftest import Connection, Shop
from tests.world.fakes import (
    USER,
    Claude,
    Outcomes,
    Scripted,
    Transaction,
    bound_over,
    graph_over,
    host_for,
    signed_in,
)
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.agent import Middleware, agent, graphs, prompt
from vasishta.agent.providers.langchain.model import PROVIDERS, model
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import Tool, pauses, reaches
from vasishta.agent.tools.computer_use import close, gather, opens, see
from vasishta.agent.tools.kernel import fork, join, new, ps, stop, tell
from vasishta.agent.tools.signature import SIGNATURES
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Service


@pytest.fixture
def host(shop: Shop, encryption: Encryption) -> Host:
    return host_for(shop.app, encryption, Outcomes())


def uninstall_call(call_id: str) -> AIMessage:
    args = {"reason": "retired", "citations": [], "names": ["shop"]}
    call = {"id": call_id, "name": "uninstall", "args": args}
    return AIMessage(content="", tool_calls=[call])


def frames(body: str) -> list[tuple[str, dict[str, object]]]:
    """The SSE stream as (event, data) pairs."""
    out = []
    for block in body.strip().split("\n\n"):
        kind, data = block.split("\n", 1)
        out.append((kind.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return out


async def test_a_bound_signature_answers_json_and_a_refusal_as_json(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    uninstall = next(one for one in SIGNATURES if one.name == "uninstall")
    bound = Tool(host, Transaction(connection).connections, uninstall, user_id=USER)
    rests: dict[str, object] = {"reason": "retired", "citations": []}
    (removed,) = json.loads((await bound.invoke(**rests, names=["shop"]))[0])
    assert (removed["name"], removed["removed"]) == ("shop", True)
    (outcome,) = json.loads((await bound.invoke(**rests, names=["shop"]))[0])
    assert (outcome["removed"], outcome["refusal"]) == (False, "unknown_service")
    assert [tool.name for tool in bound_over(host, Transaction(connection).connections)] == [
        "rest",
        "grpc",
        "graphql",
        "install",
        "update",
        "uninstall",
        "search",
        "fetch",
        "webhook",
        "web",
        "schedule",
        "scheduled",
        "unschedule",
        "python",
        "bash",
        "mouse",
        "keyboard",
        *(one.NAME for one in (see, close, gather)),
        "remember",
        "recall",
        "revise",
        "forget",
        "fold",
        "unfold",
        "read",
        *(one.NAME for one in (opens, new, fork, join, stop, tell, ps)),
    ]


def test_the_model_waits_the_configured_seconds_which_the_client_counts_in_milliseconds(
    host: Host,
) -> None:
    routed = model(host.config)
    assert isinstance(routed, ChatOpenRouter)
    assert routed.request_timeout == host.config.model_timeout_s * 1000


async def test_a_call_that_does_not_fit_its_shape_is_refused_as_malformed(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    args = {"reason": "look", "citations": [], "service": "tinyfish"}
    half = {"id": "w1", "name": "web", "args": args}
    replies = [AIMessage(content="", tool_calls=[half]), AIMessage(content="could not")]
    connections = Transaction(connection).connections
    kept: list[Middleware] = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=replies), kept)
    client = await signed_in(application(host, connections, graph))
    seen = frames((await client.post("/chats", json={"text": "candles?"})).text)
    assert [k for k, _ in seen] == ["tool_call", "tool_result", "text", "answer"]
    refused = json.loads(str(seen[1][1]["result"]).split("\n", 1)[1])
    assert refused["refusal"] == "malformed_call"
    assert "method and an endpoint" in refused["message"]


def test_the_pause_is_on_every_signature_that_confirms() -> None:
    assert set(pauses().interrupt_on) == {
        "install",
        "update",
        "uninstall",
        "webhook",
        "web",
        "schedule",
        "unschedule",
        "open",
    }


def test_the_agent_pauses_only_while_hitl_is_on(shop: Shop, encryption: Encryption) -> None:
    for hitl in (True, False):
        host = host_for(shop.app, encryption, Outcomes(), hitl=hitl)
        graph, _ = graphs(host, InMemorySaver())
        assert any("HumanInTheLoop" in name for name in graph.nodes) is hitl


def test_a_held_call_reaches_past_the_chat_only_when_its_tool_says_so() -> None:
    given: dict[str, object] = {"reason": "the user asked", "citations": []}
    assert reaches({"name": "uninstall", "args": {**given, "names": ["github"]}})
    assert reaches({"name": "web", "args": {**given, "pin": True, "service": "brave"}})
    assert not reaches({"name": "web", "args": {**given, "endpoint": "/search"}})
    assert not reaches({"name": "unschedule", "args": {**given, "id": "timer#c551277490bb"}})
    assert not reaches({"name": "mouse", "args": {**given, "window": "window#a1f3c0e2d9b4"}})
    assert not reaches({"name": "uninstall", "args": {**given, "names": []}})


async def test_a_turn_pauses_on_a_confirming_call_and_resumes_on_the_decision(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    replies = [
        uninstall_call("c1"),
        AIMessage(content="gone"),
        uninstall_call("c2"),
        AIMessage(content="kept"),
    ]
    connections = Transaction(connection).connections
    kept: list[Middleware] = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=replies), kept)
    app = application(host, connections, graph)
    client = await signed_in(app)
    opened = await client.post("/chats", json={"text": "remove the shop"})
    chat = opened.headers["x-chat"]
    assert [(k, d.get("name")) for k, d in frames(opened.text)] == [
        ("tool_call", "uninstall"),
        ("ask", "uninstall"),
    ]
    assert frames(opened.text)[1][1]["reaches"] is True
    resumed = await client.post(f"/chats/{chat}", json={"approve": True})
    seen = frames(resumed.text)
    assert [k for k, _ in seen] == ["uninstalling", "uninstalling", "tool_result", "text", "answer"]
    pointer, result = str(seen[2][1]["result"]).split("\n", 1)
    assert pointer.startswith("[result#")
    assert len(pointer) == len("[result#]") + 12
    assert [(o["name"], o["removed"]) for o in json.loads(result)] == [("shop", True)]
    assert (seen[-1][1]["kind"], str(seen[-1][1]["content"]).split("\n", 1)[1]) == (
        "answer",
        "gone",
    )
    assert await Service.installed(connection) == []
    again = await client.post("/chats", json={"text": "remove it again"})
    refused = await client.post(f"/chats/{again.headers['x-chat']}", json={"approve": False})
    seen = frames(refused.text)
    assert [k for k, _ in seen] == ["tool_result", "text", "answer"]
    assert "reject" in str(seen[0][1]["result"]).lower()
    assert str(seen[-1][1]["content"]).split("\n", 1)[1] == "kept"


async def test_without_the_window_no_pointer_tool_is_bound_and_no_section_is_told(
    host: Host, connection: Connection
) -> None:
    quiet = replace(host, config=host.config.model_copy(update={"window": False}))
    names = [tool.name for tool in bound_over(quiet, Transaction(connection).connections)]
    assert "fold" not in names
    assert "rest" in names
    told = prompt(window=False)
    assert "\n# window\n" not in told
    assert "fold" not in told
    assert "\n# memory\n" in told


async def test_without_process_no_chat_tool_is_bound_and_no_section_is_told(
    host: Host, connection: Connection
) -> None:
    quiet = replace(host, config=host.config.model_copy(update={"process": False}))
    names = [tool.name for tool in bound_over(quiet, Transaction(connection).connections)]
    assert not {"new", "fork", "join", "stop", "tell", "ps"} & set(names)
    assert "fold" in names
    told = prompt(window=True, process=False)
    assert "\n# process\n" not in told
    assert "fork" not in told
    assert "\n# window\n" in told
    assert "\n# process\n" not in prompt(window=False)


async def test_without_memory_no_memory_tool_is_bound_and_no_section_is_told(
    host: Host, connection: Connection
) -> None:
    quiet = replace(host, config=host.config.model_copy(update={"memory": False}))
    names = [tool.name for tool in bound_over(quiet, Transaction(connection).connections)]
    assert "recall" not in names
    assert "rest" in names
    told = prompt(window=True, memory=False)
    assert "\n# memory\n" not in told
    assert "\n## injected\n" not in told
    assert "\n# window\n" in told


def test_without_injection_the_model_is_not_told_memories_are_shown_unasked() -> None:
    told = prompt(window=True, inject=False)
    assert "\n## injected\n" not in told
    assert "shown to you by pointer" not in told
    assert "\n# memory\n" in told
    assert "recall finds them" in told
    assert "\n## injected\n" in prompt(window=True)


def test_a_model_is_made_by_the_provider_its_name_begins_with(host: Host) -> None:
    local = model(host.config, "ollama:lfm3")
    assert isinstance(local, ChatOllama)
    assert local.model == "lfm3"
    direct = model(host.config, "anthropic:claude-haiku-5-5")
    assert isinstance(direct, ChatAnthropic)
    assert direct.model == "claude-haiku-5-5"


def test_opus_and_sonnet_5_6_think_at_medium_effort_and_drop_outdated_thinking(host: Host) -> None:
    for name in ("claude-opus-5-6", "claude-sonnet-5-6"):
        made = model(host.config, f"anthropic:{name}")
        assert isinstance(made, ChatAnthropic)
        assert made.max_tokens == 128_000
        assert made.effort == "medium"
        assert made.thinking is not None
        assert made.thinking["block_binding"] == {"prefix_mismatch_behavior": "drop_block"}


async def test_claude_is_told_to_cache_the_instructions_and_other_models_get_them_plain() -> None:
    claude = Claude(model="claude-opus-5-6", api_key=SecretStr("test-only"))
    other = Scripted(replies=[AIMessage("done")])
    for one in (claude, other):
        graph = agent(one, [], [], InMemorySaver(), "Be brief.")
        await graph.ainvoke(
            {"messages": [HumanMessage("hi")]}, {"configurable": {"thread_id": "one"}}
        )
    mark = {"type": "ephemeral"}
    assert claude.seen[0].content == [{"type": "text", "text": "Be brief.", "cache_control": mark}]
    assert other.seen[0][0].content == "Be brief."


def test_openai_and_gemini_models_are_called_direct_on_their_own_keys(host: Host) -> None:
    keyed = host.config.model_copy(
        update={"openai_key": SecretStr("openai-test"), "gemini_key": SecretStr("gemini-test")}
    )
    direct = model(keyed, "openai:gpt-6-luna")
    assert isinstance(direct, ChatOpenAI)
    assert direct.model_name == "gpt-6-luna"
    google = model(keyed, "gemini:gemini-pro")
    assert isinstance(google, ChatGoogleGenerativeAI)
    assert google.model == "gemini-pro"


def test_every_provider_makes_its_model_before_its_key_is_set(host: Host) -> None:
    keys = {"model_key": None, "anthropic_key": None, "openai_key": None, "gemini_key": None}
    keyless = host.config.model_copy(update=keys)
    for provider in PROVIDERS:
        assert model(keyless, f"{provider}:any") is not None
