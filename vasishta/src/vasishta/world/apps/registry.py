"""The apps as the desktop declares them, registered into world.apps at boot, each embedded once."""

import json
from pathlib import Path
from typing import Self

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, JsonValue

from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refused

FILE = Path(__file__).with_name("apps.json")
HELD = "SELECT name, description, opens, default_for, control, model FROM world.apps"
UPSERT = """
    INSERT INTO world.apps (name, description, opens, default_for, control, model, vector)
    VALUES (%s, %s, %s, %s, %s, %s, %s)
    ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description,
        opens = EXCLUDED.opens, default_for = EXCLUDED.default_for, control = EXCLUDED.control,
        model = EXCLUDED.model, vector = EXCLUDED.vector, updated_at = now()
"""
GONE = "DELETE FROM world.apps WHERE NOT (name = ANY(%s))"


class App(BaseModel):
    """One app: what it is for, the types it opens, those it opens by default, its control."""

    model_config = {"frozen": True}

    name: str
    description: str
    opens: list[str]
    default_for: list[str]
    control: dict[str, JsonValue] | None = None

    def text(self) -> str:
        """What is embedded: the name, the line, and the types, so a type finds its app too."""
        return f"{self.name}: {self.description} Opens {', '.join(self.opens)}."

    @classmethod
    def held(cls, row: dict[str, object]) -> Self:
        return cls.model_validate({key: value for key, value in row.items() if key != "model"})


def load(path: Path = FILE) -> tuple[App, ...]:
    return tuple(App.model_validate(row) for row in json.loads(path.read_text()))


APPS = load()


async def registered[Row](
    host: Host, connection: AsyncConnection[Row], apps: tuple[App, ...] = APPS
) -> list[App]:
    """The table made equal to the file: new and changed apps embedded, gone names dropped."""
    model = host.config.embedder.model
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(HELD)
        held = {row["name"]: (App.held(row), row["model"]) for row in await cursor.fetchall()}
    changed = [app for app in apps if held.get(app.name) != (app, model)]
    if changed:
        vectors = await host.embed([app.text() for app in changed])
        for app, vector in zip(changed, vectors, strict=True):
            control = None if app.control is None else Jsonb(app.control)
            values = (app.name, app.description, app.opens, app.default_for, control, model)
            await connection.execute(UPSERT, (*values, str(vector)))
    await connection.execute(GONE, ([app.name for app in apps],))
    return changed


async def registered_at_boot(host: Host, connections: Connections) -> None:
    """At boot; the embedder not answering leaves the table as it was until the next boot."""
    try:
        async with connections() as connection:
            await registered(host, connection)
    except Refused:
        return
