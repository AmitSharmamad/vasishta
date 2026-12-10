"""How a ClickHouse database describes itself: its address, its hosts, and the tables to find."""

import hashlib
from typing import Annotated

from pydantic import (
    BaseModel,
    Field,
    HttpUrl,
    JsonValue,
    StringConstraints,
    ValidationError,
    field_validator,
)

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.clickhouse.config import ClickhouseConfig
from vasishta.world.security.api.basic import Basic

TAKES = (
    "a JSON object of url, hosts, version and tables: url where its HTTP interface answers, as "
    "'https://db.example.com:8443'; hosts every host name a call may go to, with no port; the "
    "user and password are entered as user:password; version a string; tables a list of "
    "{'name': 'app.tasks', 'description': ..., 'columns': [{'name': ..., 'type': ..., "
    "'description': ...}]}, left out at first: once the user has entered the credential, the "
    "statement in the document 'schema' reads them from the database; never put a password in "
    "the spec; the descriptions are what search finds"
)

#: The key of the one document every database has; a table's key has a dot, so none is the same.
SCHEMA = "schema"
READING = (
    "How to read this database's tables, columns, types, comments and sorting keys: run the "
    "statement below as it is. Each row is one table that this sign-in can see; its name, "
    "description and columns are what the spec takes under tables, and its sorting key says "
    "which filters are fast."
)
#: ClickHouse lists only the tables the sign-in may see, so this needs no grant of its own.
TABLES = """\
SELECT concat(t.database, '.', t.name) AS name, t.engine AS engine, t.comment AS description,
  arrayMap(c -> map('name', c.2, 'type', c.3, 'description', c.4),
    arraySort(c -> c.1, groupArray((c.position, c.name, c.type, c.comment)))) AS columns,
  t.sorting_key AS sorting_key
FROM system.tables AS t
  INNER JOIN system.columns AS c ON c.database = t.database AND c.table = t.name
WHERE t.database NOT IN ('system', 'INFORMATION_SCHEMA', 'information_schema')
  AND NOT t.is_temporary
GROUP BY t.database, t.name, t.engine, t.comment, t.sorting_key
ORDER BY name"""


class Column(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    type: str
    description: str = ""


class Table(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    description: str = ""
    columns: list[Column]

    @field_validator("name")
    @classmethod
    def qualified(cls, name: str) -> str:
        """A table is found the same whatever the sign-in's search path is."""
        if "." not in name:
            message = "name the table with its database, as 'app.tasks'"
            raise ValueError(message)
        return name


class ClickhouseSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    url: HttpUrl
    #: In small letters, as a URL's host is read.
    hosts: list[Annotated[str, StringConstraints(to_lower=True)]] = Field(min_length=1)
    version: str
    tables: list[Table] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> ClickhouseSpec:
    try:
        return ClickhouseSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the ClickHouse spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "clickhouse", **api})
    searchable = " ".join(part for part in [key, description, *words] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def tabled(table: Table) -> Document:
    columns: list[JsonValue] = [one.model_dump(exclude_defaults=True) for one in table.columns]
    words = [word for one in table.columns for word in (one.name, one.description)]
    return document(table.name, table.description, {"table": table.name, "columns": columns}, words)


def describe(text: str) -> Described:
    """The plug services take: the config, the sign-in and its hosts, the documents."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    first = document(SCHEMA, READING, {"statement": TABLES}, [])
    return Described(
        config=ClickhouseConfig(url=spec.url, version=spec.version, hash=digest),
        auth=Basic(allowed_hosts=spec.hosts),
        documents=[first, *(tabled(table) for table in spec.tables)],
    )
