"""What a SQLite service needs: the schema's version and hash, and timeouts."""

from typing import Literal

from pydantic import BaseModel

from vasishta.world.core.timeouts import Timeouts


class SqliteConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["sqlite"] = "sqlite"
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
