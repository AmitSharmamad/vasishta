"""What an Elasticsearch service needs: where its API is, the spec's version and hash, timeouts."""

from typing import Literal

from pydantic import BaseModel, HttpUrl

from vasishta.world.core.timeouts import Timeouts


class ElasticsearchConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["elasticsearch"] = "elasticsearch"
    #: The scheme, host and port the API answers on; a call's path goes after it.
    url: HttpUrl
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
