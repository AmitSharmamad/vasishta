"""How a BigQuery project describes itself: its project, hosts, and the tables a search finds."""

import hashlib

from pydantic import BaseModel, Field, HttpUrl, JsonValue, ValidationError, field_validator

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.bigquery.config import BigqueryConfig
from vasishta.world.security.api.oauth import OAuth

TAKES = (
    "a JSON object of project, hosts, version and tables: project the Google Cloud project the "
    "queries run and are billed in, as 'my-project'; hosts ['bigquery.googleapis.com']; version "
    "a string; tables a list of {'name': 'shop.orders', 'description': ..., 'columns': "
    "[{'name': ..., 'type': ..., 'description': ...}]}, left out at first: once the user has "
    "signed in with Google, the statements in the document 'schema' read them; the "
    "descriptions are what search finds"
)

#: Google's sign-in, which gives a refresh token only to an offline ask.
AUTHORIZE = HttpUrl(
    "https://accounts.google.com/o/oauth2/v2/auth?access_type=offline&prompt=consent"
)
TOKEN = HttpUrl("https://oauth2.googleapis.com/token")
#: What the sign-in lets the tool do: run queries and read and change the project's data.
SCOPE = "https://www.googleapis.com/auth/bigquery"
#: The key of the one document every database has; a table's key has a dot, so none is the same.
SCHEMA = "schema"
READING = (
    "How to read this project's datasets, tables, columns, types and descriptions: run the first "
    "statement, with <location> as 'us', 'eu' or another region, to list the datasets; then the "
    "second with <dataset> put in place of a dataset's name. Each row of the second is one table: "
    "its name, description and columns are what the spec takes under tables."
)
DATASETS = (
    "SELECT schema_name, location FROM `region-<location>`.INFORMATION_SCHEMA.SCHEMATA ORDER BY 1"
)
TABLES = """\
SELECT c.table_schema || '.' || c.table_name AS name,
  ANY_VALUE(t.option_value) AS description,
  ARRAY_AGG(STRUCT(c.column_name AS name, c.data_type AS type,
    IFNULL(f.description, '') AS description) ORDER BY c.ordinal_position) AS columns
FROM `<dataset>`.INFORMATION_SCHEMA.COLUMNS c
LEFT JOIN `<dataset>`.INFORMATION_SCHEMA.COLUMN_FIELD_PATHS f
  ON f.table_name = c.table_name AND f.field_path = c.column_name
LEFT JOIN `<dataset>`.INFORMATION_SCHEMA.TABLE_OPTIONS t
  ON t.table_name = c.table_name AND t.option_name = 'description'
GROUP BY name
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
        """A table is found the same whatever dataset a statement is run from."""
        if "." not in name:
            message = "name the table with its dataset, as 'shop.orders'"
            raise ValueError(message)
        return name


class BigquerySpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    project: str = Field(min_length=1)
    hosts: list[str] = Field(min_length=1)
    version: str
    tables: list[Table] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> BigquerySpec:
    try:
        return BigquerySpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the BigQuery spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "bigquery", **api})
    searchable = " ".join(part for part in [key, description, *words] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def tabled(table: Table) -> Document:
    columns: list[JsonValue] = [one.model_dump(exclude_defaults=True) for one in table.columns]
    words = [word for one in table.columns for word in (one.name, one.description)]
    return document(table.name, table.description, {"table": table.name, "columns": columns}, words)


def describe(text: str) -> Described:
    """The plug services take: the config, the Google sign-in, the documents."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    first = document(SCHEMA, READING, {"statements": [DATASETS, TABLES]}, [])
    auth = OAuth(
        allowed_hosts=spec.hosts,
        grant="authorization_code",
        token_url=TOKEN,
        authorize_url=AUTHORIZE,
        scopes=[SCOPE],
    )
    return Described(
        config=BigqueryConfig(project=spec.project, version=spec.version, hash=digest),
        auth=auth,
        documents=[first, *(tabled(table) for table in spec.tables)],
    )
