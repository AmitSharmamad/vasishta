"""What a MongoDB service needs: the version and hash of its spec, and timeouts."""

from typing import Literal

from pydantic import BaseModel

from vasishta.world.core.timeouts import Timeouts


class MongodbConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["mongodb"] = "mongodb"
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
