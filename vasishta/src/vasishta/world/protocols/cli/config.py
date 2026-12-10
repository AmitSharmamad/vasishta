"""What a CLI's service row holds: its version and hash, and where its program is fetched from."""

from pathlib import Path
from typing import Literal, Self

from pydantic import BaseModel, Field, HttpUrl, field_validator, model_validator


class Binary(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    url: HttpUrl
    sha256: str = Field(min_length=64, max_length=64)
    command: str = Field(min_length=1)
    member: str | None = None

    @field_validator("command")
    @classmethod
    def named(cls, command: str) -> str:
        """The program is written as tools/<name>/bin/<command>, so a command is one plain name."""
        if command != Path(command).name or command.startswith("."):
            message = "command is one plain name, as 'rg'"
            raise ValueError(message)
        return command


class CliConfig(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    tool: Literal["cli"] = "cli"
    version: str
    hash: str
    pip: list[str] | None = Field(default=None, min_length=1)
    binary: Binary | None = None

    @field_validator("pip")
    @classmethod
    def packaged(cls, pip: list[str] | None) -> list[str] | None:
        """Each is handed to uv as it is, so none may read as one of uv's options."""
        if pip is not None and any(one.startswith("-") for one in pip):
            message = "a pip package is a name, as 'csvkit', never an option"
            raise ValueError(message)
        return pip

    @model_validator(mode="after")
    def sourced(self) -> Self:
        if (self.pip is None) == (self.binary is None):
            message = "give pip or binary, one of the two"
            raise ValueError(message)
        return self
