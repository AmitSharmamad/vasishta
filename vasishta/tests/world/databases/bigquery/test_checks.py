"""A call becomes one query to the project, its values named and typed; a wrong service refuses."""

import json
from uuid import UUID

import pytest
from pydantic import BaseModel

from tests.world.databases.bigquery.server import AUTH, HOST, SIGN_IN, config
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.bigquery.call import BigqueryCall, Param
from vasishta.world.databases.bigquery.checks import check
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.auth import Auth

CALL = BigqueryCall(
    service="shop",
    statement="SELECT * FROM shop.orders WHERE id = @id AND paid = @paid",
    params=[
        Param(name="id", type="INT64", value=7),
        Param(name="paid", type="BOOL", value=True),
        Param(name="price", type="NUMERIC", value="9.99"),
        Param(name="note", type="STRING", value=None),
    ],
)


def refused(call: BigqueryCall, given: BaseModel, auth: Auth = AUTH) -> Refused:
    with pytest.raises(Refused) as caught:
        check(call, given, auth)
    return caught.value


def test_the_statement_goes_as_written_with_each_value_named_typed_and_as_text() -> None:
    prepared = check(CALL, config(), AUTH)
    request = prepared.request
    assert (request.method, request.url) == (
        "POST",
        f"https://{HOST}/bigquery/v2/projects/shop-1/queries",
    )
    body = json.loads(request.body)
    assert body["query"] == CALL.statement
    assert (body["useLegacySql"], body["parameterMode"]) == (False, "NAMED")
    assert body["queryParameters"] == [
        {"name": "id", "parameterType": {"type": "INT64"}, "parameterValue": {"value": "7"}},
        {"name": "paid", "parameterType": {"type": "BOOL"}, "parameterValue": {"value": "true"}},
        {
            "name": "price",
            "parameterType": {"type": "NUMERIC"},
            "parameterValue": {"value": "9.99"},
        },
        {"name": "note", "parameterType": {"type": "STRING"}, "parameterValue": {}},
    ]
    assert body["timeoutMs"] == 1000
    assert body["formatOptions"] == {"useInt64Timestamp": True}
    assert prepared.scheme == SIGN_IN


def test_a_service_of_another_tool_refuses() -> None:
    other = PostgresConfig(version="17", hash="h")
    assert refused(CALL, other).refusal is Refusal.MALFORMED_CALL


def test_a_credential_that_is_not_a_google_sign_in_refuses() -> None:
    string = Auth(id=UUID(int=0), kind="api", config=Connection(allowed_hosts=[HOST]))
    caught = refused(CALL, config(), string)
    assert caught.refusal is Refusal.MALFORMED_CALL
    assert "Google sign-in" in str(caught)


def test_a_project_on_a_host_the_service_does_not_allow_refuses() -> None:
    elsewhere = Auth(
        id=UUID(int=0),
        kind="api",
        config=SIGN_IN.model_copy(update={"allowed_hosts": ["example.test"]}),
    )
    assert refused(CALL, config(), elsewhere).refusal is Refusal.HOST_NOT_ALLOWED
