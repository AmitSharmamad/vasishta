"""What a service called over REST needs: its address, the spec's version and hash, timeouts."""

from typing import Literal

from pydantic import BaseModel, HttpUrl

from vasishta.world.core.timeouts import Timeouts


class RestConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["rest"] = "rest"
    #: The one service the web tool calls through; it is reached like any other.
    engine: bool = False
    url: HttpUrl
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
