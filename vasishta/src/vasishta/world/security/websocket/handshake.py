"""How a socket to one service is opened and kept open; the frames are the vendor's shape."""

from typing import Literal

from pydantic import BaseModel, Field


class Open(BaseModel):
    model_config = {"frozen": True}

    open: str
    url: str
    headers: dict[str, str] = Field(default_factory=dict)


class Send(BaseModel):
    model_config = {"frozen": True}

    send: str
    frame: dict[str, object]


class Expect(BaseModel):
    model_config = {"frozen": True}

    expect: str
    match: dict[str, object]
    fail: dict[str, object] | None = None
    learn: dict[str, str] = Field(default_factory=dict)
    timeout_s: float = 15


class Control(BaseModel):
    model_config = {"frozen": True}

    match: dict[str, object]
    answer: Literal["heartbeat", "ignore", "event"]
    reply: dict[str, object] | None = None
    learn: dict[str, str] = Field(default_factory=dict)


class Handshake(BaseModel):
    model_config = {"frozen": True}

    type: Literal["handshake"] = "handshake"
    direction: Literal["dial", "accept"]
    steps: list[Open | Send | Expect]
    control: list[Control] = Field(default_factory=list)
