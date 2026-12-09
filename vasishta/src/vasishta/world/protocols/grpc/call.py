"""A gRPC call as the agent writes it: a service by name, a method, and its message as JSON."""

from pydantic import BaseModel, Field, JsonValue

#: One message in protobuf's own JSON form; the server turns it into the method's type.
Message = dict[str, JsonValue]


class GrpcCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    method: str = Field(
        description="The method as its document names it: 'package.Service/Method'."
    )
    message: Message | list[Message] = Field(
        default_factory=dict,
        description="The message as the contract shapes it, as JSON: an enum by its name, a "
        "timestamp as '2026-01-31T10:00:00Z', bytes as base64. A list of messages, in order, "
        "only where the contract shows a list.",
    )
    headers: dict[str, str] = Field(
        default_factory=dict,
        description="Extra metadata; a name passes only when the service allows it. Credentials "
        "are attached on the server.",
    )
