"""The vendors we know, as data beside this file: their auth rows, copied in at install."""

import json
from pathlib import Path

from pydantic import TypeAdapter

from vasishta.world.security.auth import Kind
from vasishta.world.security.registry import AuthConfig

MANIFESTS = Path(__file__).with_name("manifests.json")


def known(name: str) -> dict[Kind, AuthConfig]:
    """The rows the manifest holds for a service of this name; none for a name it does not know."""
    rows = json.loads(MANIFESTS.read_text()).get(name, {})
    adapter: TypeAdapter[AuthConfig] = TypeAdapter(AuthConfig)
    kinds: dict[Kind, AuthConfig] = {}
    for kind in ("api", "webhook", "websocket"):
        if kind in rows:
            kinds[kind] = adapter.validate_python(rows[kind])
    return kinds
