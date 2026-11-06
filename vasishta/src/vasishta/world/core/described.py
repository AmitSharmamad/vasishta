"""What a protocol or database says about a service from its spec: the one plug services take."""

from collections.abc import Callable

from pydantic import BaseModel

from vasishta.pointers import DocumentId
from vasishta.world.security.registry import AuthConfig


class Piece(BaseModel):
    """One unit of search, an operation or a table: what is embedded, and what the agent reads."""

    model_config = {"frozen": True}

    key: str
    searchable: str
    content: str
    #: A call that rests on this piece asks the user first, unless the service file says not.
    hitl: bool = True
    #: The piece as the agent names it once stored, document#hash; none before it is stored.
    pointer: DocumentId | None = None


class Described(BaseModel):
    """What a plug says of a service from its spec: its config, its api auth, and its pieces."""

    model_config = {"frozen": True}

    config: BaseModel
    auth: AuthConfig
    pieces: list[Piece]


class Plug(BaseModel):
    """How a tool installs a service: what its spec form is, and how it describes one."""

    model_config = {"frozen": True, "arbitrary_types_allowed": True}

    takes: str
    describe: Callable[[str], Described]
