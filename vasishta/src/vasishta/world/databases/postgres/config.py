"""What a database service needs: the schema's version and hash, and timeouts."""

from typing import Literal

from pydantic import BaseModel

from vasishta.world.core.timeouts import Timeouts


class PostgresConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["postgres"] = "postgres"
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
