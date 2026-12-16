"""What open finds before the desktop is told: each kind by its own table, a missing one refused."""

import asyncio
import json
from functools import partial
from pathlib import Path

import pytest
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.runnables import RunnableLambda
from langgraph.checkpoint.memory import InMemorySaver

from tests.conftest import Connection
from tests.world.fakes import (
    USER,
    Embedder,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    step,
    vector,
)
from vasishta.agent.providers.langchain.desktop import Asked, Found
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import heard, unstamp
from vasishta.agent.providers.langchain.process import opening
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.computer_use.call import Opening, Screen, Shown
from vasishta.computer_use.window import Window
from vasishta.host import Host
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import short
from vasishta.world.apps.registry import App, installed, registered
from vasishta.world.core.refusals import Refused
from vasishta.world.ingress.outcome import Notify
from vasishta.world.packages.bootstrap import bootstrapped
from vasishta.world.security.encryption import Encryption
from vasishta.world.timer.timer import Timer, TimerConfig

PLAN = Shown(
    id="a1f3c0e2d9b4",
    app="Text Editor",
    shows=None,
    title="plan.md",
    state="open",
    opened_by="user",
)

SCREEN = Screen(landed=None, window="plan.md", text="Q3 plan", controls=[], id=PLAN.id)


def asked(name: str) -> Asked:
    return Asked(name, USER, [])


async def test_each_kind_is_found_by_its_own_table_and_a_missing_one_refuses(
    encryption: Encryption, connection: Connection, folder: Path
) -> None:
    host = host_for(Embedder().app, encryption, files=folder)
    found = Found(host, Transaction(connection).connections, InMemorySaver())
    (folder / "plan.md").write_text("Q3 plan")
    assert (await found.of("file")(asked("/files/plan.md"))).id == "/files/plan.md"
    memory = await Memory.write(connection, USER, "fact", "Hiring starts in August", vector("m"))
    assert (await found.of("memory")(asked(short(memory.id)))).id == str(memory.id)
    config = TimerConfig(cron="0 9 * * *", outcome=Notify(message="stand-up"))
    timer = await Timer.write(connection, USER, "stand-up", config, vector("t"))
    assert (await found.of("timer")(asked(short(timer.id)))).id == str(timer.id)
    await Window.kept(connection, USER, [PLAN])
    assert (await found.of("window")(asked(PLAN.id))).kind == "window"
    for kind, name in (
        ("file", "/files/gone.md"),
        ("memory", "a1b2c3d4e5f6"),
        ("chat", "a1b2c3d4e5f6"),
    ):
        with pytest.raises(Refused):
            await found.of(kind)(asked(name))


async def test_an_app_is_found_by_its_name_the_desktops_or_a_packages(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    found = Found(host, Transaction(connection).connections, InMemorySaver())
    bank = App(name="bank", description="Bank", opens=["bank.example"], default_for=[])
    await installed(host, connection, bank.model_copy(update={"entry": "index.html"}))
    await registered(host, connection)
    await bootstrapped(host, connection)
    for name, at in (("bank", "bank"), ("Text Editor", "Text Editor"), ("chess", "/chess")):
        opened = await found.of("app")(asked(name))
        assert (opened.kind, opened.id) == ("app", at)
    with pytest.raises(Refused, match="search with kind app"):
        await found.of("app")(asked("nothing"))


async def answered(host: Host, connection: Connection, screen: Screen) -> Opening:
    """What the desktop is asked to open, once its page has answered with the screen."""
    act = await host.desktop.pages[USER].get()
    assert act is not None
    assert isinstance(act.call, Opening)
    await Window.kept(connection, USER, [PLAN])
    host.desktop.answer(USER, act.id, screen)
    return act.call


async def test_open_answers_the_window_or_why_none_opened(
    encryption: Encryption, connection: Connection, folder: Path
) -> None:
    host = host_for(Embedder().app, encryption, files=folder)
    (folder / "plan.md").write_text("Q3 plan")
    host.desktop.connect(USER)
    calls = [step(one, "open", reason="show", pointer="file#/files/plan.md") for one in "ab"]
    calls.append(step("c", "open", reason="show", pointer="file#/files/gone.md"))
    model = Scripted(replies=[*calls, AIMessage(content="shown")])
    graph = graph_over(host, Transaction(connection).connections, model, [pauses()])
    config = config_for("c1", USER)
    asked = InputAgentState(messages=[HumanMessage("show me the plan")])
    running = asyncio.create_task(graph.ainvoke(asked, config))
    shut = SCREEN.model_copy(update={"id": None})
    assert (await answered(host, connection, SCREEN)).by == "c1"
    await answered(host, connection, shut)
    await running
    kept = (await graph.aget_state(config)).values["messages"]
    first, second, third = [json.loads(str(m.content)) for m in kept if isinstance(m, ToolMessage)]
    assert first["title"] == PLAN.title
    assert (second["refusal"], third["refusal"]) == ("not_allowed", "malformed_call")


@pytest.mark.usefixtures("service_id")
async def test_a_document_and_a_message_of_the_chat_before_are_found(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    saver = InMemorySaver()
    connections = Transaction(connection).connections
    found = Found(host, connections, saver)
    cursor = await connection.execute("SELECT id FROM world.documents")
    row = await cursor.fetchone()
    assert row is not None
    assert (await found.of("document")(asked(short(row["id"])))).kind == "document"
    graph = graph_over(host, connections, Scripted(replies=[]), [], saver)
    said = heard("the plan")
    name = unstamp(str(said.content))[0]
    assert name is not None
    before = config_for("b" * 12, USER)
    await graph.aupdate_state(before, {"messages": [said]})
    assert (await found.of("chat")(asked("b" * 12))).id == "b" * 12
    later = HumanMessage(opening("b" * 12, {"brief": "go on", "pointers": []}))
    here = RunnableLambda(partial(found.stamped, kind="user"))
    opened = await here.ainvoke(Asked(name, USER, [later]), config_for("c" * 12, USER))
    assert (opened.kind, opened.id, opened.chat) == ("user", name, "b" * 12)
    with pytest.raises(Refused, match="continued from"):
        await here.ainvoke(Asked("0" * 12, USER, [later]), config_for("c" * 12, USER))


async def test_an_open_that_does_not_fit_is_refused_and_not_asked_about(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    model = Scripted(replies=[step("o1", "open", reason="show"), AIMessage(content="could not")])
    graph = graph_over(host, Transaction(connection).connections, model, [pauses()])
    config = config_for("c1", USER)
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("show me")]), config)
    held = await graph.aget_state(config)
    assert held.interrupts == ()
    (told,) = [str(m.content) for m in held.values["messages"] if isinstance(m, ToolMessage)]
    assert json.loads(told)["refusal"] == "malformed_call"
