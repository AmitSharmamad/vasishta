"""A REST call as the agent writes it: a service by name, a method, a path, and its parts."""

from typing import Literal

from pydantic import BaseModel, Field, JsonValue

Method = Literal["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
READS = frozenset({"GET", "HEAD", "OPTIONS"})
#: What a body is: an object, or an array for the services that take a bare list; never text.
Body = dict[str, JsonValue] | list[JsonValue]
#: What a path or query value is: a scalar as the contract types it; a query value may be a list.
Scalar = str | int | float | bool
Query = dict[str, Scalar | list[Scalar]]


class RestCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    method: Method
    endpoint: str = Field(
        description="A path starting with '/', with placeholders like '/users/{id}'. Never a URL."
    )
    path_params: dict[str, Scalar] = Field(
        default_factory=dict, description="One value per placeholder in the endpoint."
    )
    query_params: Query = Field(default_factory=dict)
    body: Body | None = Field(
        default=None,
        description="An object, or an array, as the contract shapes it; sent as the Content-Type "
        "header says: JSON by default, form fields, or multipart text parts. Leave it out for "
        "GET and HEAD.",
    )
    headers: dict[str, str] = Field(
        default_factory=dict,
        description="Extra headers. Content-Type always passes; other names only when the "
        "service allows them. Credentials are attached on the server.",
    )


def reads(call: BaseModel) -> bool:
    return isinstance(call, RestCall) and call.method in READS
