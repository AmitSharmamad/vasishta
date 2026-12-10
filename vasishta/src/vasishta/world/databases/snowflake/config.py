"""What a Snowflake service needs: its account's address, the spec's version and hash, timeouts."""

from typing import Literal

from pydantic import BaseModel

from vasishta.world.core.timeouts import Timeouts


class SnowflakeConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["snowflake"] = "snowflake"
    #: The account's address, as https://<account>.snowflakecomputing.com.
    url: str
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
