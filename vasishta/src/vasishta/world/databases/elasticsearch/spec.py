"""How an Elasticsearch describes itself: its address, its sign-in, and the indices to find."""

import hashlib
from typing import Annotated, Literal

from pydantic import BaseModel, Field, HttpUrl, JsonValue, StringConstraints, ValidationError

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.elasticsearch.config import ElasticsearchConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.key import Key

TAKES = (
    "a JSON object of url, hosts, sign_in, version and indices: url where the API answers, as "
    "'https://search.example.com:9243'; hosts every host name a call may go to, with no port; "
    "sign_in 'api_key' for an API key or 'basic' for a user and password entered as "
    "user:password; version a string; indices a list of {'name': 'tasks', 'description': ..., "
    "'fields': [{'name': ..., 'type': ..., 'description': ...}]}, left out at first: once the "
    "user has entered the credential, the requests in the document 'schema' read them; never put "
    "a key or a password in the spec; the descriptions are what search finds"
)

READING = (
    "Read the indices of this Elasticsearch.\nThe first request lists every index with its size; "
    "the second gives one index's fields and their types. Each index's name, description and "
    "fields are what the spec takes under indices."
)
INDICES: JsonValue = {"method": "GET", "path": "/_cat/indices", "query": {"format": "json"}}
MAPPING: JsonValue = {"method": "GET", "path": "/<index>/_mapping"}


class Part(BaseModel):
    """One field of an index; a nested one by its path, as 'owner.name'."""

    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    type: str
    description: str = ""


class Index(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    description: str = ""
    fields: list[Part]


class ElasticsearchSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    url: HttpUrl
    #: In small letters, as a URL's host is read.
    hosts: list[Annotated[str, StringConstraints(to_lower=True)]] = Field(min_length=1)
    sign_in: Literal["api_key", "basic"]
    version: str
    indices: list[Index] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> ElasticsearchSpec:
    try:
        return ElasticsearchSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the Elasticsearch spec: {faults}") from error


def signed(spec: ElasticsearchSpec) -> Key | Basic:
    """An API key rides the Authorization header after 'ApiKey'; a user and password as basic."""
    if spec.sign_in == "api_key":
        return Key(allowed_hosts=spec.hosts, place="header", name="Authorization", prefix="ApiKey")
    return Basic(allowed_hosts=spec.hosts)


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(
        summary=summary, description=description, api={"tool": "elasticsearch", **api}
    )
    searchable = " ".join(part for part in [key, description, *words] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def indexed(index: Index) -> Document:
    """One index; its key says so, so that one named schema stands beside the schema."""
    fields: list[JsonValue] = [one.model_dump(exclude_defaults=True) for one in index.fields]
    words = [word for one in index.fields for word in (one.name, one.description)]
    api: dict[str, JsonValue] = {"index": index.name, "fields": fields}
    return document(f"index {index.name}", index.description, api, words)


def describe(text: str) -> Described:
    """The plug services take: the config, the sign-in and its hosts, the documents."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    schema = document("schema", READING, {"requests": [INDICES, MAPPING]}, [])
    return Described(
        config=ElasticsearchConfig(url=spec.url, version=spec.version, hash=digest),
        auth=signed(spec),
        documents=[schema, *(indexed(one) for one in spec.indices)],
    )
