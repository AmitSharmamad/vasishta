"""What a BigQuery service needs: its project, the spec's version and hash, and timeouts."""

from typing import Literal

from pydantic import BaseModel

from vasishta.world.core.timeouts import Timeouts


class BigqueryConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["bigquery"] = "bigquery"
    #: The Google Cloud project every query runs and is billed in.
    project: str
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
