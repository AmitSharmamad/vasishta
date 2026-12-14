"""What a tool declares about itself, once, next to its function; the kernel's gate reads it."""

from collections.abc import Callable
from dataclasses import dataclass

from pydantic import BaseModel


@dataclass(frozen=True)
class Traits:
    """A call it `reaches` of is every chat's, not this chat's: the desktop asks it."""

    reads: Callable[[BaseModel], bool]
    sends_out: bool
    untrusted: bool
    #: Asks the user in every mode when it says so of a call; None never asks.
    confirms: Callable[[BaseModel], bool] | None = None
    reaches: Callable[[BaseModel], bool] | None = None
    #: The tool acts on a service's documents: its calls cite them, and a cited call is a click.
    cites: bool = False
    #: Takes `offload`: a long answer becomes a file unless a caller that is not the model asks.
    offloads: bool = False
    lasts: bool = False
    wakes: bool = False
