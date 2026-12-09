"""A GraphQL call as the agent writes it: a service by name, one operation, and its variables."""

from graphql import FieldNode, GraphQLError, OperationDefinitionNode, OperationType, parse
from pydantic import BaseModel, Field, JsonValue, field_validator


def operation(query: str) -> OperationDefinitionNode:
    """The one operation the text holds; fragments may stand beside it."""
    try:
        definitions = parse(query).definitions
    except GraphQLError as error:
        message = f"the query does not parse: {error.message}"
        raise ValueError(message) from error
    found = [one for one in definitions if isinstance(one, OperationDefinitionNode)]
    if len(found) != 1:
        message = f"a call is one operation; this holds {len(found)}"
        raise ValueError(message)
    return found[0]


class GraphqlCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    query: str = Field(
        description="One query or mutation in GraphQL, with one top-level field, the one its "
        "document names, and the fields you want back. Values go in variables: "
        "'query($id: ID!) { issue(id: $id) { title } }'."
    )
    variables: dict[str, JsonValue] = Field(
        default_factory=dict, description="One value per variable the query declares, as JSON."
    )
    headers: dict[str, str] = Field(
        default_factory=dict,
        description="Extra headers; a name passes only when the service allows it. Credentials "
        "are attached on the server.",
    )

    @field_validator("query")
    @classmethod
    def single(cls, query: str) -> str:
        """One top-level field, so that a call rests on one document; a subscription never ends."""
        asked = operation(query)
        if asked.operation is OperationType.SUBSCRIPTION:
            message = "a subscription cannot be called; ask with a query"
            raise ValueError(message)
        fields = asked.selection_set.selections
        if len(fields) != 1 or not isinstance(fields[0], FieldNode):
            message = "a call has one top-level field; make one call for each"
            raise ValueError(message)
        return query


def reads(call: BaseModel) -> bool:
    return isinstance(call, GraphqlCall) and operation(call.query).operation is OperationType.QUERY
