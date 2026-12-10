"""How a SQL Server database describes itself: its hosts, and the tables a search should find."""

import hashlib

from pydantic import AnyUrl, BaseModel, Field, JsonValue, ValidationError, field_validator

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.sqlserver.config import SqlserverConfig
from vasishta.world.security.api.basic import Basic

TAKES = (
    "a JSON object of url, hosts, version and tables: url where the database answers, as "
    "'mssql://db.example.com:1433/sales'; hosts every host name it may go to, as "
    "['db.example.com'], with no port; version a string; tables a list of {'name': 'dbo.tasks', "
    "'description': ..., 'columns': [{'name': ..., 'type': ..., 'description': ...}]}, left out "
    "at first: once the user has entered a user and password as user:password, the statement in "
    "the document 'schema' reads them from the database; never put a password in the spec; the "
    "descriptions are what search finds"
)

#: The key of the one document every database has; a table's key has a dot, so none is the same.
SCHEMA = "schema"
READING = (
    "How to read this database's tables, views, columns, types, descriptions and keys: run the "
    "statement below as it is. Each row is one table or view that this sign-in can read; its "
    "name, description and columns are what the spec takes under tables, and its keys and "
    "references say how tables join."
)
#: The catalog views show each sign-in only what it may use, so this needs no grant of its own.
TABLES = """\
SELECT s.name + '.' + o.name AS name,
  CASE o.type WHEN 'U' THEN 'table' ELSE 'view' END AS kind,
  COALESCE(CAST(d.value AS nvarchar(max)), '') AS description,
  (SELECT c.name, TYPE_NAME(c.user_type_id) AS type,
      COALESCE(CAST(e.value AS nvarchar(max)), '') AS description
    FROM sys.columns c
    LEFT JOIN sys.extended_properties e ON e.class = 1 AND e.major_id = c.object_id
      AND e.minor_id = c.column_id AND e.name = 'MS_Description'
    WHERE c.object_id = o.object_id ORDER BY c.column_id FOR JSON PATH) AS columns,
  (SELECT k.name, k.type_desc AS kind,
      (SELECT c.name FROM sys.index_columns i
        JOIN sys.columns c ON c.object_id = i.object_id AND c.column_id = i.column_id
        WHERE i.object_id = k.parent_object_id AND i.index_id = k.unique_index_id
        ORDER BY i.key_ordinal FOR JSON PATH) AS columns
    FROM sys.key_constraints k WHERE k.parent_object_id = o.object_id
    ORDER BY k.name FOR JSON PATH) AS keys,
  (SELECT p.name AS [column], OBJECT_SCHEMA_NAME(f.referenced_object_id) + '.'
      + OBJECT_NAME(f.referenced_object_id) AS [table], r.name AS [to]
    FROM sys.foreign_key_columns f
    JOIN sys.columns p ON p.object_id = f.parent_object_id AND p.column_id = f.parent_column_id
    JOIN sys.columns r ON r.object_id = f.referenced_object_id
      AND r.column_id = f.referenced_column_id
    WHERE f.parent_object_id = o.object_id FOR JSON PATH) AS [references]
FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
LEFT JOIN sys.extended_properties d ON d.class = 1 AND d.major_id = o.object_id
  AND d.minor_id = 0 AND d.name = 'MS_Description'
WHERE o.type IN ('U', 'V') AND o.is_ms_shipped = 0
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
        """A table is found the same whatever the sign-in's default schema is."""
        if "." not in name:
            message = "name the table with its schema, as 'dbo.tasks'"
            raise ValueError(message)
        return name


class SqlserverSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    url: AnyUrl
    hosts: list[str] = Field(min_length=1)
    version: str
    tables: list[Table] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> SqlserverSpec:
    try:
        return SqlserverSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the SQL Server spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "sqlserver", **api})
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
        config=SqlserverConfig(url=spec.url, version=spec.version, hash=digest),
        auth=Basic(allowed_hosts=spec.hosts),
        documents=[first, *(tabled(table) for table in spec.tables)],
    )
