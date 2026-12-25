"""A gRPC call as the agent writes it: a service by name, a method, and its message as JSON."""

from pydantic import BaseModel, Field, JsonValue

from vasishta.world.core.timeouts import Timeouts

#: What goes out, in protobuf's own JSON form: a message is an object, one of protobuf's own types
#: the value it stands for, such as a time as text, and several messages are a list.
Message = dict[str, JsonValue] | list[JsonValue] | str | int | float | bool


class GrpcCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str
    method: str = Field(description="'package.Service/Method'.")
    message: Message = Field(
        default_factory=dict,
        description="An enum by its name, a timestamp as '2026-01-31T10:00:00Z', bytes as base64. "
        "A list, in order, only where the contract shows one.",
    )
    headers: dict[str, str] = Field(
        default_factory=dict,
        description="Any name; one ending in -bin holds bytes, as base64.",
    )
    timeout: float | None = Field(
        default=None,
        gt=0,
        description=f"Seconds the whole call may take; {Timeouts().total_s:g} when left out.",
    )
