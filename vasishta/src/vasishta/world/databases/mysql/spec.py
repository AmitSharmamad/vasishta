"""How a MySQL database describes itself: its address, its hosts, and the tables to find."""

import hashlib

from pydantic import AnyUrl, BaseModel, Field, JsonValue, ValidationError, field_validator

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mysql.config import MysqlConfig
from vasishta.world.security.api.basic import Basic

TAKES = (
    "a JSON object of url, hosts, version and tables: url where the database is, as "
    "'mysql://db.example.com:3306/shop'; hosts every host name the url may name, with no port; "
    "version a string; tables a list of {'name': 'shop.tasks', 'description': ..., 'columns': "
    "[{'name': ..., 'type': ..., 'description': ...}]}, left out at first: once the user has "
    "entered the sign-in as user:password, the statement in the document 'schema' reads them "
    "from the database; never put a password in the spec; the descriptions are what search finds"
)

#: The key of the one document every database has; a table's key has a dot, so none is the same.
SCHEMA = "schema"
READING = (
    "How to read this database's tables, views, columns, types, comments and keys: run the "
    "statement below as it is. Each row is one table or view that this sign-in can see; its name, "
    "description and columns are what the spec takes under tables, and its keys say how tables "
    "join."
)
#: MySQL lists only what the sign-in may use, so this needs no grant of its own.
TABLES = """\
SELECT CONCAT(t.TABLE_SCHEMA, '.', t.TABLE_NAME) AS name,
  IF(t.TABLE_TYPE = 'VIEW', 'view', 'table') AS kind,
  t.TABLE_COMMENT AS description,
  (SELECT JSON_ARRAYAGG(JSON_OBJECT('name', c.COLUMN_NAME, 'type', c.COLUMN_TYPE,
      'description', c.COLUMN_COMMENT))
    FROM information_schema.COLUMNS c
    WHERE c.TABLE_SCHEMA = t.TABLE_SCHEMA AND c.TABLE_NAME = t.TABLE_NAME) AS columns,
  (SELECT JSON_ARRAYAGG(CONCAT(k.CONSTRAINT_NAME, ' (', k.COLUMN_NAME, ')',
      IFNULL(CONCAT(' REFERENCES ', k.REFERENCED_TABLE_SCHEMA, '.', k.REFERENCED_TABLE_NAME,
        ' (', k.REFERENCED_COLUMN_NAME, ')'), '')))
    FROM information_schema.KEY_COLUMN_USAGE k
    WHERE k.TABLE_SCHEMA = t.TABLE_SCHEMA AND k.TABLE_NAME = t.TABLE_NAME) AS `keys`
FROM information_schema.TABLES t
WHERE t.TABLE_SCHEMA NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys')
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
        """A table is found the same whatever database the url names."""
        if "." not in name:
            message = "name the table with its database, as 'shop.tasks'"
            raise ValueError(message)
        return name


class MysqlSpec(BaseModel):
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


def read(text: str) -> MysqlSpec:
    try:
        return MysqlSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the MySQL spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "mysql", **api})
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
        config=MysqlConfig(url=spec.url, version=spec.version, hash=digest),
        auth=Basic(allowed_hosts=spec.hosts),
        documents=[first, *(tabled(table) for table in spec.tables)],
    )
