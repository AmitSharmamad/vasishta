"""How long a call to a service may take: to connect, between chunks, and in all."""

from pydantic import BaseModel


class Timeouts(BaseModel):
    model_config = {"frozen": True}

    connect_s: float = 5
    read_s: float = 30
    total_s: float = 300
