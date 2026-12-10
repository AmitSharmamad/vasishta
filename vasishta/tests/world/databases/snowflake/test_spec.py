"""A Snowflake spec becomes a config, a bearer key for its hosts, and documents search can find."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.snowflake.config import SnowflakeConfig
from vasishta.world.databases.snowflake.spec import TABLES, describe
from vasishta.world.security.api.key import Key

HOST = "acme.snowflakecomputing.com"
ORDERS = {
    "name": "SHOP.PUBLIC.ORDERS",
    "description": "What was bought.\nOne row an order.",
    "columns": [
        {"name": "ID", "type": "NUMBER"},
        {"name": "TOTAL", "type": "NUMBER", "description": "In cents."},
    ],
}


def spec(**parts: object) -> str:
    return json.dumps({"url": f"https://{HOST}", "hosts": [HOST], "version": "1", **parts})


def test_a_spec_with_no_tables_says_how_to_read_them() -> None:
    described = describe(spec())
    (document,) = described.documents
    assert document.key == "schema"
    assert document.hitl
    assert json.loads(document.content)["api"] == {"tool": "snowflake", "statement": TABLES}
    assert described.auth == Key(
        allowed_hosts=[HOST], place="header", name="Authorization", prefix="Bearer"
    )
    assert isinstance(described.config, SnowflakeConfig)
    assert (described.config.url, described.config.version) == (f"https://{HOST}", "1")


def test_each_table_is_a_document_found_by_its_columns_and_their_words() -> None:
    first, table = describe(spec(tables=[ORDERS])).documents
    assert (first.key, table.key, table.hitl) == ("schema", "SHOP.PUBLIC.ORDERS", True)
    content = json.loads(table.content)
    assert content["summary"] == "What was bought."
    assert content["api"]["columns"][1] == {
        "name": "TOTAL",
        "type": "NUMBER",
        "description": "In cents.",
    }
    assert "In cents." in table.searchable


@pytest.mark.parametrize(
    "parts",
    [
        {"hosts": []},
        {"tables": [{**ORDERS, "name": "ORDERS"}]},
        {"token": "never here"},
    ],
)
def test_a_spec_that_is_not_whole_refuses(parts: dict[str, object]) -> None:
    with pytest.raises(Refused) as refused:
        describe(spec(**parts))
    assert refused.value.refusal is Refusal.PAYLOAD_INVALID
