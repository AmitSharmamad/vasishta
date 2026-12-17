"""The apps in world.apps: the desktop's, made equal to its file at boot; a package's, installed."""

import json
from datetime import datetime
from pathlib import Path
from typing import Literal, Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, JsonValue

from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refused

FILE = Path(__file__).with_name("apps.json")
#: The apps the agent does not click or type in, by name: the user's list, never an app's own word.
HANDS_OFF = frozenset(json.loads(Path(__file__).with_name("hands_off.json").read_text()))
#: How a default package's entry names the desktop's own window: an address, not a file.
ROUTE = "/"
Origin = Literal["desktop", "package", "default"]
COLUMNS = "name, description, opens, default_for, control, version, entry, icon, service_id"
HELD = f"SELECT {COLUMNS}, model FROM world.apps WHERE origin = 'desktop'"
SHOWN = f"SELECT {COLUMNS}, origin, updated_at FROM world.apps ORDER BY name"
UPSERT = f"""
    INSERT INTO world.apps ({COLUMNS}, origin, model, vector)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description,
        opens = EXCLUDED.opens, default_for = EXCLUDED.default_for, control = EXCLUDED.control,
        version = EXCLUDED.version, entry = EXCLUDED.entry, icon = EXCLUDED.icon,
        service_id = EXCLUDED.service_id, origin = EXCLUDED.origin,
        model = EXCLUDED.model, vector = EXCLUDED.vector, updated_at = now()
"""
GONE = "DELETE FROM world.apps WHERE origin = 'desktop' AND NOT (name = ANY(%s))"
REMOVE = "DELETE FROM world.apps WHERE name = %s AND origin = 'package'"
RETIRED = "DELETE FROM world.apps WHERE origin = 'default' AND NOT (name = ANY(%s))"


class App(BaseModel):
    """One app: what it is for, the types it opens, those it opens by default, its control."""

    model_config = {"frozen": True}

    name: str
    description: str
    opens: list[str]
    default_for: list[str]
    control: dict[str, JsonValue] | None = None
    #: A package's version and the file its window loads; the desktop's own apps have neither.
    version: str | None = None
    entry: str | None = None
    #: A package's icon and the service it brought; the desktop's own apps have neither.
    icon: str | None = None
    service_id: UUID | None = None

    def text(self) -> str:
        """What is embedded: the name, the line, and the types, so a type finds its app too."""
        return f"{self.name}: {self.description} Opens {', '.join(self.opens)}."

    def values(self, origin: Origin, model: str) -> tuple[object, ...]:
        """The row's values in the order UPSERT names them, but the vector."""
        control = None if self.control is None else Jsonb(self.control)
        own = (self.name, self.description, self.opens, self.default_for, control)
        return (*own, self.version, self.entry, self.icon, self.service_id, origin, model)

    @classmethod
    def held(cls, row: dict[str, object]) -> Self:
        return cls.model_validate({key: value for key, value in row.items() if key != "model"})


class Shown(BaseModel):
    """One row as GET /apps lists it: the app, where it came from, and when it last changed."""

    model_config = {"frozen": True}

    name: str
    description: str
    opens: list[str]
    default_for: list[str]
    control: dict[str, JsonValue] | None
    version: str | None
    entry: str | None
    icon: str | None
    service_id: UUID | None
    origin: Origin
    updated_at: datetime


def address(entry: str | None) -> str | None:
    """A default package's desktop address, from its entry; none for any other app."""
    return entry if entry is not None and entry.startswith(ROUTE) else None


def load(path: Path = FILE) -> tuple[App, ...]:
    return tuple(App.model_validate(row) for row in json.loads(path.read_text()))


APPS = load()


async def written[Row](
    host: Host, connection: AsyncConnection[Row], apps: list[App], origin: Origin
) -> None:
    """Each app embedded and written under this origin; the same name again is replaced."""
    model = host.config.embedder.model
    vectors = await host.embed([app.text() for app in apps])
    for app, vector in zip(apps, vectors, strict=True):
        await connection.execute(UPSERT, (*app.values(origin, model), str(vector)))


async def registered[Row](
    host: Host, connection: AsyncConnection[Row], apps: tuple[App, ...] = APPS
) -> list[App]:
    """The desktop's rows made equal to the file: new and changed apps embedded, gone names gone."""
    model = host.config.embedder.model
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(HELD)
        held = {row["name"]: (App.held(row), row["model"]) for row in await cursor.fetchall()}
    changed = [app for app in apps if held.get(app.name) != (app, model)]
    if changed:
        await written(host, connection, changed, "desktop")
    await connection.execute(GONE, ([app.name for app in apps],))
    return changed


async def registered_at_boot(host: Host, connections: Connections) -> None:
    """At boot; the embedder not answering leaves the table as it was until the next boot."""
    try:
        async with connections() as connection:
            await registered(host, connection)
    except Refused:
        return


async def installed[Row](
    host: Host, connection: AsyncConnection[Row], app: App, origin: Origin = "package"
) -> None:
    """A package's app, embedded and written under its origin; the desktop's boot leaves it."""
    await written(host, connection, [app], origin)


async def removed[Row](connection: AsyncConnection[Row], name: str) -> bool:
    """A package's app row gone; false when no package of that name had one."""
    cursor = await connection.execute(REMOVE, (name,))
    return cursor.rowcount > 0


async def retired[Row](connection: AsyncConnection[Row], names: list[str]) -> None:
    """The default packages' rows whose names the server no longer ships, gone."""
    await connection.execute(RETIRED, (names,))


async def listed[Row](connection: AsyncConnection[Row]) -> list[Shown]:
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(SHOWN)
        return [Shown.model_validate(row) for row in await cursor.fetchall()]
