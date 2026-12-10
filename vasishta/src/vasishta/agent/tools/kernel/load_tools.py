"""Load tools: the named tools put into this chat, there for the rest of it."""

from pydantic import BaseModel, Field

NAME = "load_tools"
DESCRIPTION = (
    "Load the tools a step needs, only when you know they are needed, all in one call; each "
    "stays for the rest of this chat."
)


class LoadToolsCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    names: list[str] = Field(min_length=1, description="Names from the list below.")


class Loaded(BaseModel):
    """What a load answers: the tools it put into the chat."""

    model_config = {"frozen": True}

    loaded: list[str]
