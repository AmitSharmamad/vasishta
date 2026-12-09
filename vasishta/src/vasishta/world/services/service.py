"""An installed service: its spec, and what its tool needs to reach it."""

from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.services.registry import ServiceConfig

COLUMNS = "id, name, config, spec, state, installed_at"
#: The current services a reader asks for; the match is the one line the two readers differ on.
CURRENT = f"""
    SELECT {COLUMNS} FROM world.services s WHERE s.state = 'current' AND {{match}}
    ORDER BY s.name OFFSET %(offset)s LIMIT %(limit)s
"""
SEARCH = "(%(name)s = '' OR s.name ILIKE '%%' || %(name)s || '%%')"
BY_SEARCH = CURRENT.format(match=SEARCH)
MATCHING = f"SELECT count(*) FROM world.services s WHERE s.state = 'current' AND {SEARCH}"
INSTALL = f"""
    INSERT INTO world.services (name, config, spec, state) VALUES (%s, %s, %s, 'current')
    ON CONFLICT (name) DO UPDATE
        SET config = EXCLUDED.config, spec = EXCLUDED.spec, state = 'current', installed_at = now()
    RETURNING {COLUMNS}
"""
LETTERS = set("abcdefghijklmnopqrstuvwxyz0123456789-_")


def plain(name: str) -> str:
    """The one rule for a name, a service's or a package's; a validator raises as it says."""
    if not name or not name[0].isalpha() or set(name) - LETTERS:
        message = "a name is lowercase letters, digits, - or _, starting with a letter"
        raise ValueError(message)
    return name


class Service(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    name: str
    config: ServiceConfig
    spec: str | None
    state: Literal["staged", "current"]
    installed_at: datetime

    @property
    def tool(self) -> str:
        return self.config.tool

    @classmethod
    async def get[Row](cls, connection: AsyncConnection[Row], name: str) -> Self:
        """The current row by name; a service that is not installed refuses."""
        query = f"SELECT {COLUMNS} FROM world.services WHERE name = %s AND state = 'current'"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (name,))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.UNKNOWN_SERVICE, f"{name} is not installed")
        return cls.model_validate(row)

    @classmethod
    async def install[Row](
        cls, connection: AsyncConnection[Row], name: str, config: BaseModel, spec: str | None
    ) -> Self:
        """Write the service as current, replacing a row of the same name."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(INSTALL, (name, Jsonb(config.model_dump(mode="json")), spec))
            row = await cursor.fetchone()
        return cls.model_validate(row)

    async def rewrite[Row](self, connection: AsyncConnection[Row], spec: str) -> None:
        """The same service with another spec; its config and its sign-in as they are."""
        await connection.execute(
            "UPDATE world.services SET spec = %s WHERE id = %s", (spec, self.id)
        )

    @classmethod
    async def remove[Row](cls, connection: AsyncConnection[Row], name: str) -> None:
        """Delete the service and, through the keys, its documents, links, webhooks and events."""
        cursor = await connection.execute("DELETE FROM world.services WHERE name = %s", (name,))
        if cursor.rowcount == 0:
            raise Refused(Refusal.UNKNOWN_SERVICE, f"{name} is not installed")

    @classmethod
    async def installed[Row](cls, connection: AsyncConnection[Row]) -> list[Self]:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(f"SELECT {COLUMNS} FROM world.services ORDER BY name")
            return [cls.model_validate(row) for row in await cursor.fetchall()]


class Page(BaseModel):
    """One page of current services by name, and how many match in all."""

    model_config = {"frozen": True}

    services: list[Service]
    total: int

    @classmethod
    async def read[Row](
        cls, connection: AsyncConnection[Row], name: str = "", offset: int = 0, limit: int = 50
    ) -> Self:
        params = {"name": name, "offset": offset, "limit": limit}
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(BY_SEARCH, params)
            services = [Service.model_validate(row) for row in await cursor.fetchall()]
            await cursor.execute(MATCHING, params)
            counted = await cursor.fetchone()
        assert counted is not None
        return cls(services=services, total=int(counted["count"]))
