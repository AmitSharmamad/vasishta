"""How a SQLite database describes itself: a version, and its tables with their columns."""

import hashlib

from pydantic import BaseModel, Field, JsonValue, ValidationError

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.sqlite.config import SqliteConfig
from vasishta.world.security.api.connection import Connection

TAKES = (
    "a JSON object of version and tables: version a string; tables a list of {'name': ..., "
    "'description': ..., 'columns': [{'name': ..., 'type': ..., 'description': ...}]}, each "
    "description what search finds. Leave tables out at first: the user enters the absolute path "
    "of the file as the credential, the schema document says how to read the tables with the "
    "sqlite tool, and the spec is then written again with them"
)

CREATED = "SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name"
COLUMNS = 'SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info(?)'


class Column(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    #: As the table declares it; SQLite lets a column have none.
    type: str = ""
    description: str = ""


class Table(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    description: str = ""
    columns: list[Column]


class SqliteSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    version: str
    tables: list[Table] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> SqliteSpec:
    try:
        return SqliteSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the SQLite spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "sqlite", **api})
    searchable = " ".join(part for part in [key, description, *words] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def schema() -> Document:
    """How the tables are read from the database itself, as calls ready to make."""
    calls: list[JsonValue] = [
        {"statement": CREATED},
        {"statement": COLUMNS, "params": ["<a table's name>"]},
    ]
    said = (
        "Read the schema of this database.\nThe first call gives the CREATE statement of every "
        "table, view, index and trigger; the second the columns of one table or view."
    )
    return document("schema", said, {"calls": calls}, [])


def tabled(table: Table) -> Document:
    """One table; its key says table, so that one named schema stands beside the schema."""
    columns: list[JsonValue] = [one.model_dump(exclude_defaults=True) for one in table.columns]
    words = [word for one in table.columns for word in (one.name, one.description)]
    api: dict[str, JsonValue] = {"table": table.name, "columns": columns}
    return document(f"table {table.name}", table.description, api, words)


def describe(text: str) -> Described:
    """The plug services take: the config, the api auth, the schema's document and the tables'."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    return Described(
        config=SqliteConfig(version=spec.version, hash=digest),
        auth=Connection(allowed_hosts=[]),
        documents=[schema(), *(tabled(one) for one in spec.tables)],
    )
