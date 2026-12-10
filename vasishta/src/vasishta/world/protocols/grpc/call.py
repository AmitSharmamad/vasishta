"""A gRPC call as the agent writes it: a service by name, a method, and its message as JSON."""

from pydantic import BaseModel, Field, JsonValue

#: One message in protobuf's own JSON form; the server turns it into the method's type.
Message = dict[str, JsonValue]


class GrpcCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str
    method: str = Field(description="'package.Service/Method'.")
    message: Message | list[Message] = Field(
        default_factory=dict,
        description="An enum by its name, a timestamp as '2026-01-31T10:00:00Z', bytes as base64. "
        "A list, in order, only where the contract shows one.",
    )
    headers: dict[str, str] = Field(
        default_factory=dict,
        description="A name passes only where the service allows it.",
    )
