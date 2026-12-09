"""What a service called over gRPC needs: its address, the spec's version and hash, timeouts."""

from typing import Literal

from pydantic import BaseModel, HttpUrl

from vasishta.world.core.timeouts import Timeouts


class GrpcConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["grpc"] = "grpc"
    url: HttpUrl
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
