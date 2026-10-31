"""Every shipped vendor row is a valid scheme, and no vendor is named anywhere in code."""

import json
from pathlib import Path

from pydantic import TypeAdapter

from vasishta.world.security.registry import AuthConfig

SOURCE = Path(__file__).parents[3] / "src" / "vasishta" / "world" / "security"
MANIFESTS = json.loads((SOURCE / "manifests.json").read_text())
KINDS = {"api", "webhook", "websocket"}


def test_every_row_is_a_scheme_of_its_kind() -> None:
    adapter: TypeAdapter[AuthConfig] = TypeAdapter(AuthConfig)
    for vendor, rows in MANIFESTS.items():
        assert set(rows) <= KINDS, vendor
        for kind, config in rows.items():
            scheme = adapter.validate_python(config)
            assert scheme.type != "connection" or kind == "api", vendor


def test_no_vendor_is_named_in_code() -> None:
    code = "\n".join(path.read_text() for path in SOURCE.parents[1].rglob("*.py"))
    for vendor in MANIFESTS:
        assert vendor not in code.lower(), vendor
