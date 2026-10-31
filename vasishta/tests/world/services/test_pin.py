"""The engine is the one service marked on its config; pinning moves the mark, onto REST only."""

import psycopg
import pytest
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.services.service import Service
from vasishta.world.web.engine import pin, pinned

Connection = psycopg.AsyncConnection[DictRow]


async def installed(connection: Connection, name: str, tool: str = "rest") -> None:
    config = {"tool": tool, "url": f"https://{name}.test", "version": "1", "hash": "h"}
    if tool == "postgres":
        config = {"tool": tool, "dsn": "postgresql://x@localhost/x", "version": "1", "hash": "h"}
    await connection.execute(
        "INSERT INTO world.services (name, config, state) VALUES (%s, %s, 'current')",
        (name, Jsonb(config)),
    )


async def test_nothing_pinned_refuses(connection: Connection) -> None:
    with pytest.raises(Refused) as refused:
        await pinned(connection)
    assert refused.value.refusal is Refusal.NOT_LIVE


async def test_a_pin_marks_the_config_and_the_mark_moves(connection: Connection) -> None:
    await installed(connection, "tinyfish")
    await installed(connection, "exa")
    engine = await pin(connection, "tinyfish")
    assert engine.tool == "rest"
    assert isinstance(engine.config, RestConfig)
    assert engine.config.engine
    assert str(engine.config.url) == "https://tinyfish.test/"
    assert (await pinned(connection)).name == "tinyfish"
    again = await pin(connection, "tinyfish")
    assert isinstance(again.config, RestConfig)
    assert again.config.engine
    await pin(connection, "exa")
    assert (await pinned(connection)).name == "exa"
    before = await Service.get(connection, "tinyfish")
    assert isinstance(before.config, RestConfig)
    assert (before.tool, before.config.engine) == ("rest", False)


async def test_only_a_rest_service_can_be_pinned(connection: Connection) -> None:
    await installed(connection, "warehouse", tool="postgres")
    with pytest.raises(Refused) as refused:
        await pin(connection, "warehouse")
    assert refused.value.refusal is Refusal.MALFORMED_CALL
