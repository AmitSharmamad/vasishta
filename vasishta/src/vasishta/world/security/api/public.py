"""An API that takes no credential: calls are bound to its hosts and nothing is attached."""

from typing import Literal

from vasishta.world.security.api.calling import Calling


class Public(Calling):
    type: Literal["public"] = "public"
