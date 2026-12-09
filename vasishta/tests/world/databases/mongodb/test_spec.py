"""A MongoDB spec read: the schema's document, one per collection, and what is refused."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mongodb.config import MongodbConfig
from vasishta.world.databases.mongodb.spec import describe
from vasishta.world.security.api.connection import Connection

FIELDS = [
    {"name": "title", "type": "string", "description": "In a few words."},
    {"name": "owner.id", "type": "objectId"},
]
TASKS = {"name": "tasks", "description": "What is to be done.\nFrom a sample.", "fields": FIELDS}


def spec(**parts: object) -> str:
    return json.dumps({"hosts": ["DB.example.test"], "version": "7", **parts})


def test_a_spec_with_no_collections_says_how_to_read_them() -> None:
    described = describe(spec())
    assert isinstance(described.config, MongodbConfig)
    assert (described.config.version, len(described.config.hash)) == ("7", 64)
    assert described.auth == Connection(allowed_hosts=["db.example.test"])
    (schema,) = described.documents
    assert (schema.key, schema.hitl) == ("schema", True)
    content = json.loads(schema.content)
    assert "guess" in content["description"]
    assert content["api"]["tool"] == "mongodb"
    commands = content["api"]["commands"]
    assert [next(iter(one)) for one in commands] == ["listCollections", "listIndexes", "aggregate"]


def test_each_collection_is_a_document_even_one_named_schema() -> None:
    described = describe(spec(collections=[TASKS, {"name": "schema", "fields": []}]))
    _, tasks, other = described.documents
    assert (tasks.key, other.key, tasks.hitl) == ("collection tasks", "collection schema", True)
    content = json.loads(tasks.content)
    assert content["summary"] == "What is to be done."
    assert content["api"] == {"tool": "mongodb", "collection": "tasks", "fields": FIELDS}
    assert tasks.searchable == (
        "collection tasks What is to be done. From a sample. title In a few words. owner.id"
    )


@pytest.mark.parametrize(
    ("text", "said"),
    [
        ("hosts", "JSON"),
        (spec(hosts=[]), "hosts"),
        (spec(url="mongodb://u:p@h"), "url"),
        (spec(collections=[{"name": "tasks"}]), "collections.0.fields"),
    ],
)
def test_a_spec_that_is_not_one_is_refused_by_what_is_wrong(text: str, said: str) -> None:
    with pytest.raises(Refused) as refused:
        describe(text)
    assert refused.value.refusal is Refusal.PAYLOAD_INVALID
    assert said in refused.value.message
