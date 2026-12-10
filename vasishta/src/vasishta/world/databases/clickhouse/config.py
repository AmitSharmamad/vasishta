"""What a ClickHouse service needs: where it answers, the schema's version and hash, timeouts."""

from typing import Literal

from pydantic import BaseModel, HttpUrl

from vasishta.world.core.timeouts import Timeouts


class ClickhouseConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["clickhouse"] = "clickhouse"
    #: The scheme, host and port the API answers on; a call's path goes after it.
    url: HttpUrl
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
