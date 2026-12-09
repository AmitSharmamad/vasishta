"""How a MongoDB database describes itself: its hosts, and the collections a search should find."""

import hashlib
from typing import Annotated

from pydantic import BaseModel, Field, JsonValue, StringConstraints, ValidationError

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mongodb.config import MongodbConfig
from vasishta.world.security.api.connection import Connection

TAKES = (
    "a JSON object of hosts, version and collections: hosts every host name the connection string "
    "may name, as ['db.example.com'], with no port; version a string; collections a list of "
    "{'name': 'tasks', 'description': ..., 'fields': [{'name': ..., 'type': ..., 'description': "
    "...}]}, left out at first: once the user has entered the connection string, the commands in "
    "the document 'schema' read them from the database; never put the string in the spec; the "
    "descriptions are what search finds, and one whose fields were read from a sample says so"
)

READING = (
    "Read the collections of this database.\nThe first command lists every collection and view; "
    "options.validator, where there is one, is the rule its documents keep. The second gives one "
    "collection's indexes, the third some of its documents, taken at random. MongoDB keeps no "
    "list of fields: those read from a sample are a guess, since other documents may have more, "
    "fewer or other types, and the collection's description in the spec must say so."
)
COLLECTIONS: JsonValue = {"listCollections": 1}
INDEXES: JsonValue = {"listIndexes": "<collection>"}
#: Twenty documents show the usual fields and still fit in an answer.
SAMPLE: JsonValue = {
    "aggregate": "<collection>",
    "pipeline": [{"$sample": {"size": 20}}],
    "cursor": {},
}


class Part(BaseModel):
    """One field of a collection's documents; a nested one by its path, as 'address.city'."""

    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    type: str
    description: str = ""


class Collection(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    description: str = ""
    fields: list[Part]


class MongodbSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    #: In small letters, as the driver reads a host from the string.
    hosts: list[Annotated[str, StringConstraints(to_lower=True)]] = Field(min_length=1)
    version: str
    collections: list[Collection] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> MongodbSpec:
    try:
        return MongodbSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the MongoDB spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "mongodb", **api})
    searchable = " ".join(part for part in [key, description, *words] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def collected(collection: Collection) -> Document:
    """One collection; its key says so, so that one named schema stands beside the schema."""
    fields: list[JsonValue] = [one.model_dump(exclude_defaults=True) for one in collection.fields]
    words = [word for one in collection.fields for word in (one.name, one.description)]
    api: dict[str, JsonValue] = {"collection": collection.name, "fields": fields}
    return document(f"collection {collection.name}", collection.description, api, words)


def describe(text: str) -> Described:
    """The plug services take: the config, the hosts the string may name, the documents."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    schema = document("schema", READING, {"commands": [COLLECTIONS, INDEXES, SAMPLE]}, [])
    return Described(
        config=MongodbConfig(version=spec.version, hash=digest),
        auth=Connection(allowed_hosts=spec.hosts),
        documents=[schema, *(collected(one) for one in spec.collections)],
    )
