"""A Redis spec read: the schema's document, one per pattern of keys, and what is refused."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.redis.config import RedisConfig
from vasishta.world.databases.redis.spec import describe
from vasishta.world.security.api.basic import Basic

URL = "redis://cache.example.test:6379/0"
USERS = {"pattern": "user:*", "type": "hash", "description": "One user.\nRead from the names."}


def spec(**parts: object) -> str:
    return json.dumps({"url": URL, "hosts": ["Cache.example.test"], "version": "8", **parts})


def test_a_spec_with_no_keys_says_how_to_read_them() -> None:
    described = describe(spec())
    assert isinstance(described.config, RedisConfig)
    assert (described.config.version, len(described.config.hash)) == ("8", 64)
    assert str(described.config.url) == URL
    assert described.auth == Basic(allowed_hosts=["cache.example.test"])
    (schema,) = described.documents
    assert (schema.key, schema.hitl) == ("schema", True)
    content = json.loads(schema.content)
    assert content["api"]["tool"] == "redis"
    assert [one[0] for one in content["api"]["commands"]] == ["INFO", "SCAN", "TYPE"]


def test_each_pattern_is_a_document_even_one_named_schema() -> None:
    described = describe(spec(keys=[USERS, {"pattern": "schema", "type": "string"}]))
    _, users, other = described.documents
    assert (users.key, other.key) == ("keys user:*", "keys schema")
    content = json.loads(users.content)
    assert content["summary"] == "One user."
    assert content["api"] == {"tool": "redis", "pattern": "user:*", "type": "hash"}
    assert users.searchable == "keys user:* One user. Read from the names. hash"


@pytest.mark.parametrize(
    ("text", "said"),
    [
        ("not json", "the Redis spec"),
        (json.dumps({"url": URL, "hosts": [], "version": "8"}), "hosts"),
        (json.dumps({"hosts": ["a"], "version": "8"}), "url"),
        (
            json.dumps({"url": URL, "hosts": ["a"], "version": "8", "keys": [{"pattern": "x"}]}),
            "type",
        ),
        (json.dumps({"url": URL, "hosts": ["a"], "version": "8", "extra": 1}), "extra"),
    ],
)
def test_a_spec_that_is_not_one_is_refused_with_what_is_wrong(text: str, said: str) -> None:
    with pytest.raises(Refused) as raised:
        describe(text)
    assert raised.value.refusal is Refusal.PAYLOAD_INVALID
    assert said in raised.value.message
