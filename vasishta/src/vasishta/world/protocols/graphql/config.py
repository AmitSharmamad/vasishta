"""What a service called over GraphQL needs: its address, the spec's version and hash, timeouts."""

from typing import Literal

from pydantic import BaseModel, HttpUrl

from vasishta.world.core.timeouts import Timeouts


class GraphqlConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["graphql"] = "graphql"
    #: The one address every call goes to, its path included.
    url: HttpUrl
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
