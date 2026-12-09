"""How a Postgres database describes itself: its hosts, and the tables a search should find."""

import hashlib

from pydantic import BaseModel, Field, JsonValue, ValidationError, field_validator

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.security.api.connection import Connection

TAKES = (
    "a JSON object of hosts, version and tables: hosts every host name the connection string may "
    "go to, as ['db.example.com'], with no port; version a string; tables a list of {'name': "
    "'public.tasks', 'description': ..., 'columns': [{'name': ..., 'type': ..., 'description': "
    "...}]}, left out at first: once the user has entered the connection string, the statement "
    "in the document 'schema' reads them from the database; never put the string in the spec; "
    "the descriptions are what search finds"
)

#: The key of the one document every database has; a table's key has a dot, so none is the same.
SCHEMA = "schema"
READING = (
    "How to read this database's tables, views, columns, types, comments and keys: run the "
    "statement below as it is. Each row is one table or view that this sign-in can use; its name, "
    "description and columns are what the spec takes under tables, and its keys say how tables "
    "join."
)
#: The catalog is open to every role, so this needs no grant; what the role cannot use is left out.
TABLES = """\
SELECT n.nspname || '.' || c.relname AS name,
  CASE c.relkind WHEN 'r' THEN 'table' WHEN 'p' THEN 'table' WHEN 'f' THEN 'foreign table'
    WHEN 'v' THEN 'view' ELSE 'materialized view' END AS kind,
  coalesce(obj_description(c.oid, 'pg_class'), '') AS description,
  (SELECT coalesce(json_agg(json_build_object('name', a.attname,
      'type', format_type(a.atttypid, a.atttypmod),
      'description', coalesce(col_description(c.oid, a.attnum), '')) ORDER BY a.attnum), '[]')
    FROM pg_attribute a
    WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columns,
  ARRAY(SELECT pg_get_constraintdef(k.oid) FROM pg_constraint k
    WHERE k.conrelid = c.oid AND k.contype IN ('p', 'u', 'f') ORDER BY k.conname) AS keys
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p', 'f', 'v', 'm') AND NOT c.relispartition
  AND n.nspname <> 'information_schema' AND left(n.nspname, 3) <> 'pg_'
  AND has_schema_privilege(n.oid, 'USAGE')
  AND has_any_column_privilege(c.oid, 'SELECT, INSERT, UPDATE')
ORDER BY 1"""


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
            message = "name the table with its schema, as 'public.tasks'"
            raise ValueError(message)
        return name


class PostgresSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    hosts: list[str] = Field(min_length=1)
    version: str
    tables: list[Table] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> PostgresSpec:
    try:
        return PostgresSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the Postgres spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "postgres", **api})
    searchable = " ".join(part for part in [key, description, *words] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def tabled(table: Table) -> Document:
    columns: list[JsonValue] = [one.model_dump(exclude_defaults=True) for one in table.columns]
    words = [word for one in table.columns for word in (one.name, one.description)]
    return document(table.name, table.description, {"table": table.name, "columns": columns}, words)


def describe(text: str) -> Described:
    """The plug services take: the config, the hosts the string may name, the documents."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    first = document(SCHEMA, READING, {"statement": TABLES}, [])
    return Described(
        config=PostgresConfig(version=spec.version, hash=digest),
        auth=Connection(allowed_hosts=spec.hosts),
        documents=[first, *(tabled(table) for table in spec.tables)],
    )
