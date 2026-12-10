"""What a Redis service needs: where it answers, the version and hash of its spec, timeouts."""

from typing import Literal

from pydantic import AnyUrl, BaseModel

from vasishta.world.core.timeouts import Timeouts


class RedisConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["redis"] = "redis"
    #: The host, port and numbered database, as 'redis://cache.example.com:6379/0'.
    url: AnyUrl
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
