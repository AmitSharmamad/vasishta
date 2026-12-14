"""What open finds before the desktop is told: each kind by its own table, a missing one refused."""

from pathlib import Path

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from tests.conftest import Connection
from tests.world.fakes import USER, Embedder, Transaction, host_for, vector
from vasishta.agent.providers.langchain.desktop import Asked, Found
from vasishta.computer_use.call import Shown
from vasishta.computer_use.window import Window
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
