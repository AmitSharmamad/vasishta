"""A GraphQL call's text: one operation with one top-level field, and whether it only reads."""

from uuid import uuid4

import pytest
from pydantic import HttpUrl, ValidationError

from vasishta.world.core.refusals import Refused
from vasishta.world.protocols.graphql.call import GraphqlCall, reads
from vasishta.world.protocols.graphql.checks import ACCEPT, check
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth
from vasishta.world.security.webhook.token import Token


def call(query: str) -> GraphqlCall:
    return GraphqlCall(service="notes", query=query)


def test_a_query_reads_and_a_mutation_changes() -> None:
    assert reads(call("{ size }"))
    assert reads(call("query Mutation { size }"))
    assert reads(call('query { note(name: "a") { ...All } } fragment All on Note { name }'))
    assert not reads(call('mutation { keep(note: {name: "a"}) { name } }'))
    assert not reads(call('# query { size }\nmutation { keep(note: {name: "a"}) { name } }'))


@pytest.mark.parametrize(
    ("query", "said"),
    [
        ("note a", "does not parse"),
        ("", "does not parse"),
        ("query A { size } mutation B { keep }", "this holds 2"),
        ("fragment All on Note { name }", "this holds 0"),
        ("subscription { kept { name } }", "subscription"),
        ("mutation { a: keep b: keep }", "one top-level field"),
        ("mutation { ...Both } fragment Both on Mutation { a: keep b: keep }", "one top-level"),
    ],
)
def test_anything_but_one_operation_on_one_field_is_refused(query: str, said: str) -> None:
    with pytest.raises(ValidationError, match=said):
        call(query)


def test_an_allowed_header_goes_and_no_other_and_accept_is_graphqls() -> None:
    public = Public(allowed_hosts=["api.example.test"], allowed_headers=["X-Team", "Accept"])
    proven = Auth(id=uuid4(), kind="api", config=public)
    service = GraphqlConfig(url=HttpUrl("https://api.example.test/graphql"), version="1", hash="h")
    headers = {"x-team": "a", "X-Other": "b", "accept": "text/html"}
    asked = GraphqlCall(service="notes", query="{ size }", headers=headers)
    assert check(asked, service, proven).headers == {"x-team": "a", "Accept": ACCEPT}


def test_checks_refuse_what_is_not_called_over_graphql() -> None:
    key = Key(allowed_hosts=["api.example.test"], place="header", name="X-Key")
    proven = Auth(id=uuid4(), kind="api", config=key)
    url = HttpUrl("https://api.example.test/graphql")
    with pytest.raises(Refused, match="not called over GraphQL"):
        check(call("{ size }"), RestConfig(url=url, version="1", hash="h"), proven)
    unproven = Auth(id=uuid4(), kind="api", config=Token(header="X"))
    with pytest.raises(Refused, match="no way to be called"):
        check(call("{ size }"), GraphqlConfig(url=url, version="1", hash="h"), unproven)
