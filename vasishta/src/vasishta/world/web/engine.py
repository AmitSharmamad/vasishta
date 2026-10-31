"""The engine: the one installed REST service the web tool calls through, marked on its config."""

from psycopg import AsyncConnection
from psycopg.rows import dict_row

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.services.service import COLUMNS, Service

PINNED = f"""
    SELECT {COLUMNS} FROM world.services
    WHERE (config ->> 'engine')::boolean AND state = 'current'
"""
UNPIN = """UPDATE world.services SET config = config - 'engine' WHERE config ? 'engine'"""
PIN = """UPDATE world.services SET config = config || '{"engine": true}' WHERE name = %s"""


async def pinned[Row](connection: AsyncConnection[Row]) -> Service:
    """The one current service marked as the engine; none refuses."""
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(PINNED)
        row = await cursor.fetchone()
    if row is None:
        message = "no engine is pinned to the web; pin an installed service"
        raise Refused(Refusal.NOT_LIVE, message)
    return Service.model_validate(row)


async def pin[Row](connection: AsyncConnection[Row], name: str) -> Service:
    """The named REST service becomes the engine; the mark leaves the one before."""
    service = await Service.get(connection, name)
    if not isinstance(service.config, RestConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{name} is not called over REST")
    await connection.execute(UNPIN)
    await connection.execute(PIN, (name,))
    return await Service.get(connection, name)
