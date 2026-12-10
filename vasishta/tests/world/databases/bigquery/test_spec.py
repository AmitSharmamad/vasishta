"""A BigQuery spec becomes a config with its project, a Google sign-in, and documents to find."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.bigquery.config import BigqueryConfig
from vasishta.world.databases.bigquery.spec import DATASETS, SCOPE, TABLES, describe
from vasishta.world.security.api.oauth import OAuth

ORDERS = {
    "name": "shop.orders",
    "description": "What was bought.\nOne row an order.",
    "columns": [
        {"name": "id", "type": "INT64"},
        {"name": "buyer", "type": "STRING", "description": "Who paid."},
    ],
}


def spec(**parts: object) -> str:
    given = {"project": "shop-1", "hosts": ["bigquery.googleapis.com"], "version": "v2"}
    return json.dumps(given | parts)


def test_a_spec_with_no_tables_says_how_to_read_them_and_signs_in_with_google() -> None:
    described = describe(spec())
    (document,) = described.documents
    assert (document.key, document.hitl) == ("schema", True)
    api = json.loads(document.content)["api"]
    assert api == {"tool": "bigquery", "statements": [DATASETS, TABLES]}
    assert isinstance(described.auth, OAuth)
    assert (described.auth.grant, described.auth.scopes) == ("authorization_code", [SCOPE])
    assert described.auth.allowed_hosts == ["bigquery.googleapis.com"]
    assert isinstance(described.config, BigqueryConfig)
    assert (described.config.project, described.config.version) == ("shop-1", "v2")


def test_each_table_is_a_document_found_by_its_columns_and_their_words() -> None:
    first, table = describe(spec(tables=[ORDERS])).documents
    assert (first.key, table.key) == ("schema", "shop.orders")
    assert table.searchable == "shop.orders What was bought. One row an order. id buyer Who paid."
    assert json.loads(table.content) == {
        "summary": "What was bought.",
        "description": "What was bought. One row an order.",
        "api": {"tool": "bigquery", "table": "shop.orders", "columns": ORDERS["columns"]},
    }


def test_a_table_without_its_dataset_or_a_spec_without_a_project_refuses() -> None:
    for wrong in (spec(tables=[{**ORDERS, "name": "orders"}]), json.dumps({"version": "v2"})):
        with pytest.raises(Refused) as caught:
            describe(wrong)
        assert caught.value.refusal is Refusal.PAYLOAD_INVALID
    with pytest.raises(Refused) as caught:
        describe(spec(tables=[{**ORDERS, "name": "orders"}]))
    assert "with its dataset" in str(caught.value)
