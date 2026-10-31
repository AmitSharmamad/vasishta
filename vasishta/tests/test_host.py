"""The host builds from the config, reaches the database, and closes what it opened."""

from tests.world.fakes import Outcomes
from vasishta.config import load
from vasishta.host import build, close


async def test_build_reaches_the_database_and_close_releases_it() -> None:
    outcomes = Outcomes()
    host = await build(load(), outcomes.run)
    try:
        async with host.pool.connection() as connection:
            cursor = await connection.execute("SELECT 1 AS one")
            assert await cursor.fetchone() == {"one": 1}
        assert host.encryption.key_id
    finally:
        await close(host)
    assert host.pool.closed
    assert host.http.is_closed
