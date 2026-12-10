"""How a Snowflake account describes itself: its address, its hosts, the tables a search finds."""

import hashlib

from pydantic import BaseModel, Field, JsonValue, ValidationError, field_validator

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.snowflake.config import SnowflakeConfig
from vasishta.world.security.api.key import Key

TAKES = (
    "a JSON object of url, hosts, version and tables: url the account's address, as "
    "'https://<account>.snowflakecomputing.com'; hosts every host name calls may go to, as "
    "['<account>.snowflakecomputing.com']; version a string; tables a list of {'name': "
    "'SHOP.PUBLIC.ORDERS', 'description': ..., 'columns': [{'name': ..., 'type': ..., "
    "'description': ...}]}, left out at first: once the user has entered a programmatic access "
    "token, the statement in the document 'schema' reads them from the account; never put the "
    "token in the spec; the descriptions are what search finds"
)

#: The key of the one document every database has; a table's key has a dot, so none is the same.
SCHEMA = "schema"
READING = (
    "How to read this account's tables, views, columns, types and comments: run the statement "
    "below as it is, for the user's current database; to read another, put its name before "
    "information_schema. Each row is one table or view this token's role can see; its name, "
    "description and columns are what the spec takes under tables."
)
#: Each database keeps its own information_schema, which shows only what the role may use.
TABLES = """\
SELECT t.table_catalog || '.' || t.table_schema || '.' || t.table_name AS name,
  t.table_type AS kind,
  coalesce(t.comment, '') AS description,
  array_agg(object_construct('name', c.column_name, 'type', c.data_type,
    'description', coalesce(c.comment, ''))) WITHIN GROUP (ORDER BY c.ordinal_position) AS columns
FROM information_schema.tables t
JOIN information_schema.columns c
  ON c.table_catalog = t.table_catalog AND c.table_schema = t.table_schema
  AND c.table_name = t.table_name
WHERE t.table_schema <> 'INFORMATION_SCHEMA'
GROUP BY 1, 2, 3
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
        """A table is found the same whatever the token's default database and schema are."""
        if "." not in name:
            message = "name the table with its database and schema, as 'SHOP.PUBLIC.ORDERS'"
            raise ValueError(message)
        return name


class SnowflakeSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    url: str
    hosts: list[str] = Field(min_length=1)
    version: str
    tables: list[Table] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> SnowflakeSpec:
    try:
        return SnowflakeSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the Snowflake spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "snowflake", **api})
    searchable = " ".join(part for part in [key, description, *words] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def tabled(table: Table) -> Document:
    columns: list[JsonValue] = [one.model_dump(exclude_defaults=True) for one in table.columns]
    words = [word for one in table.columns for word in (one.name, one.description)]
    return document(table.name, table.description, {"table": table.name, "columns": columns}, words)


def describe(text: str) -> Described:
    """The plug services take: the config, the token's header and hosts, the documents."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    first = document(SCHEMA, READING, {"statement": TABLES}, [])
    return Described(
        config=SnowflakeConfig(url=spec.url, version=spec.version, hash=digest),
        auth=Key(allowed_hosts=spec.hosts, place="header", name="Authorization", prefix="Bearer"),
        documents=[first, *(tabled(table) for table in spec.tables)],
    )
