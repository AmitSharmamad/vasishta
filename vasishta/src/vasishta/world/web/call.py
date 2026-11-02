"""A call to the live web through the pinned engine; or, with pin, a change of engine."""

from pydantic import BaseModel, Field, model_validator

from vasishta.world.protocols.rest.call import Body, Method, Query, RestCall, Scalar


class WebCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    method: Method | None = Field(
        default=None, description="The operation's method, from the engine's documentation."
    )
    endpoint: str | None = Field(
        default=None, description="Its path, as the documentation gives it. Never a URL."
    )
    path_params: dict[str, Scalar] = Field(default_factory=dict)
    query_params: Query = Field(default_factory=dict)
    body: Body | None = Field(
        default=None,
        description="An object, or an array, as the engine's documentation shapes it; JSON by "
        "default.",
    )
    headers: dict[str, str] = Field(default_factory=dict)
    pin: bool = Field(
        default=False,
        description="Only to change the engine: true, with service, makes that installed "
        "service answer the web from now on. Nothing is called. Asks the user first.",
    )
    service: str | None = Field(default=None, description="With pin only: the service to pin.")

    @model_validator(mode="after")
    def whole(self) -> "WebCall":
        """A pin names a service and nothing else; a call has a method and an endpoint."""
        if self.pin and (self.service is None or self.endpoint is not None):
            message = "a pin names the service and nothing else"
            raise ValueError(message)
        if not self.pin and (self.method is None or self.endpoint is None):
            message = "a call has a method and an endpoint"
            raise ValueError(message)
        if not self.pin and self.service:
            message = "drop service: the engine is already pinned, a call names no service"
            raise ValueError(message)
        return self

    def through(self, engine: str) -> RestCall:
        parts = self.model_dump(exclude={"pin", "service"})
        return RestCall(service=engine, **parts)
