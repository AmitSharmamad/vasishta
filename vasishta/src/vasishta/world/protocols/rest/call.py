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

    service: str
    method: Method
    endpoint: str = Field(description="Placeholders kept: '/users/{id}'. Never a URL.")
    path_params: dict[str, Scalar] = Field(default_factory=dict)
    query_params: Query = Field(default_factory=dict)
    body: Body | None = Field(
        default=None,
        description="Sent as Content-Type says: JSON by default, form fields, or multipart text "
        "parts.",
    )
    headers: dict[str, str] = Field(
        default_factory=dict,
        description="Content-Type always passes; another name only where the service allows it.",
    )


def reads(call: BaseModel) -> bool:
    return isinstance(call, RestCall) and call.method in READS
