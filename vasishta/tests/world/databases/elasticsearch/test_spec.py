"""An Elasticsearch spec read: the schema's document, one per index, the sign-in, and refusals."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.elasticsearch.config import ElasticsearchConfig
from vasishta.world.databases.elasticsearch.spec import describe
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.key import Key

FIELDS = [
    {"name": "title", "type": "text", "description": "In a few words."},
    {"name": "owner.name", "type": "keyword"},
]
TASKS = {"name": "tasks", "description": "What is to be done.\nOne a task.", "fields": FIELDS}


def spec(**parts: object) -> str:
    whole = {
        "url": "https://search.example.test:9243",
        "hosts": ["Search.example.test"],
        "sign_in": "basic",
        "version": "8",
    }
    return json.dumps({**whole, **parts})


def test_a_spec_with_no_indices_says_how_to_read_them() -> None:
    described = describe(spec())
    assert isinstance(described.config, ElasticsearchConfig)
    config = described.config
    assert (str(config.url), config.version, len(config.hash)) == (
        "https://search.example.test:9243/",
        "8",
        64,
    )
    assert described.auth == Basic(allowed_hosts=["search.example.test"])
    (schema,) = described.documents
    assert (schema.key, schema.hitl) == ("schema", True)
    content = json.loads(schema.content)
    assert content["api"]["tool"] == "elasticsearch"
    paths = [one["path"] for one in content["api"]["requests"]]
    assert paths == ["/_cat/indices", "/<index>/_mapping"]


def test_an_api_key_rides_the_authorization_header() -> None:
    described = describe(spec(sign_in="api_key"))
    assert described.auth == Key(
        allowed_hosts=["search.example.test"],
        place="header",
        name="Authorization",
        prefix="ApiKey",
    )


def test_each_index_is_a_document_even_one_named_schema() -> None:
    described = describe(spec(indices=[TASKS, {"name": "schema", "fields": []}]))
    _, tasks, other = described.documents
    assert (tasks.key, other.key, tasks.hitl) == ("index tasks", "index schema", True)
    content = json.loads(tasks.content)
    assert content["summary"] == "What is to be done."
    assert content["api"] == {"tool": "elasticsearch", "index": "tasks", "fields": FIELDS}
    assert tasks.searchable == (
        "index tasks What is to be done. One a task. title In a few words. owner.name"
    )


@pytest.mark.parametrize(
    ("text", "said"),
    [
        (spec(hosts=[]), "hosts"),
        (spec(sign_in="token"), "sign_in"),
        (spec(url="not a url"), "url"),
        (spec(shards=1), "shards"),
        ("not json", "Elasticsearch spec"),
    ],
)
def test_a_spec_that_does_not_fit_refuses_and_says_where(text: str, said: str) -> None:
    with pytest.raises(Refused) as refused:
        describe(text)
    assert refused.value.refusal is Refusal.PAYLOAD_INVALID
    assert said in str(refused.value)
