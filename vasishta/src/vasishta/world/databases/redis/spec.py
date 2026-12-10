"""How a Redis database describes itself: its address, its hosts, and the keys to find."""

import hashlib
from typing import Annotated

from pydantic import AnyUrl, BaseModel, Field, JsonValue, StringConstraints, ValidationError

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.redis.config import RedisConfig
from vasishta.world.security.api.basic import Basic

TAKES = (
    "a JSON object of url, hosts, version and keys: url where Redis answers, as "
    "'redis://cache.example.com:6379/0' with the database number as its path; hosts every host "
    "name it may go to, with no port; version a string; keys a list of {'pattern': 'user:*', "
    "'type': 'hash', 'description': ...}, left out at first: once the user has entered the user "
    "and password as user:password, the commands in the document 'schema' read them from the "
    "database; never put a password in the spec; the descriptions are what search finds"
)

READING = (
    "Read the keys of this database.\nThe first command says how many keys each numbered "
    "database holds, the second lists some of the keys, from the cursor 0 until the cursor it "
    "answers is 0 again, and the third gives one key's type. Redis keeps no list of what its keys "
    "mean: the patterns in the spec are read from the names, and each description must say so."
)
KEYSPACE: JsonValue = ["INFO", "keyspace"]
#: A hundred names a call show the patterns and still fit in an answer.
SCAN: JsonValue = ["SCAN", "0", "COUNT", "100"]
TYPE: JsonValue = ["TYPE", "<key>"]


class Key(BaseModel):
    """The keys whose names match one pattern, as 'user:*', and the type their values hold."""

    model_config = {"frozen": True, "extra": "forbid"}

    pattern: str
    type: str
    description: str = ""


class RedisSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    url: AnyUrl
    #: In small letters, as a URL's host is read.
    hosts: list[Annotated[str, StringConstraints(to_lower=True)]] = Field(min_length=1)
    version: str
    keys: list[Key] = Field(default_factory=list)


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def read(text: str) -> RedisSpec:
    try:
        return RedisSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the Redis spec: {faults}") from error


def document(key: str, said: str, api: dict[str, JsonValue], words: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "redis", **api})
    searchable = " ".join(part for part in [key, description, *words] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def keyed(one: Key) -> Document:
    """One pattern; its key says so, so that a pattern named schema stands beside the schema."""
    api: dict[str, JsonValue] = {"pattern": one.pattern, "type": one.type}
    return document(f"keys {one.pattern}", one.description, api, [one.type])


def describe(text: str) -> Described:
    """The plug services take: the config, the sign-in and its hosts, the documents."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    schema = document("schema", READING, {"commands": [KEYSPACE, SCAN, TYPE]}, [])
    return Described(
        config=RedisConfig(url=spec.url, version=spec.version, hash=digest),
        auth=Basic(allowed_hosts=spec.hosts),
        documents=[schema, *(keyed(one) for one in spec.keys)],
    )
