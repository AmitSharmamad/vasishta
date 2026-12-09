"""A GraphQL call's text: one operation with one top-level field, and whether it only reads."""

import pytest
from pydantic import ValidationError

from vasishta.world.protocols.graphql.call import GraphqlCall, reads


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
