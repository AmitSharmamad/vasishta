"""A database reached by a connection string; the string itself is the credential."""

from typing import Literal

from pydantic import BaseModel


class Connection(BaseModel):
    model_config = {"frozen": True}

    type: Literal["connection"] = "connection"
    allowed_hosts: list[str]
