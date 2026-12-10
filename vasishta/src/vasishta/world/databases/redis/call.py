"""A Redis call as the agent writes it: a service by name, and one command."""

from pydantic import BaseModel, Field


class RedisCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    command: list[str] = Field(
        min_length=1,
        description="One Redis command, its name first and then each argument as a string, "
        "sent as written: ['HGETALL', 'user:1'], ['SET', 'greeting', 'hello', 'EX', '60'].",
    )
