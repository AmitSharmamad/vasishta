# ruff: noqa: INP001 -- a script beside the packages, not a module of the server
"""Write each package's service file from its vendor's spec, cut as an install cuts it.

Run from the server's folder, so the cut is the server's own:

    cd vasishta && uv run python ../apps/services.py ~/ai/fas-apis

The documents are the spec's operations (one per method and path), each its summary,
description and contract, exactly as installing the spec would store them. The config and the
sign-in are written here, since the specs leave them out (GitHub) or ask for every scope (Slack).
"""

import json
import sys
from pathlib import Path

from vasishta.world.protocols.rest import openapi
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.oauth import OAuth

HERE = Path(__file__).parent

#: What the package declares per operation: a change asks the user first, a read does not. The
#: method decides here, at authoring time, and a package may say otherwise for an operation whose
#: method misleads; the server never derives it.
READS = frozenset({"GET", "HEAD", "OPTIONS"})
OVERRIDES: dict[str, dict[str, bool]] = {"github": {}, "slack": {}}

#: Each package's spec in the fas-apis corpus, and how its service signs in.
SERVICES = {
    "github": {
        "spec": "openapi/vendor/github.openapi.json",
        "auth": Key(
            place="header",
            name="Authorization",
            prefix="Bearer",
            allowed_hosts=["api.github.com"],
        ),
    },
    "slack": {
        "spec": "openapi/generated/slack.openapi.json",
        "auth": OAuth(
            grant="authorization_code",
            authorize_url="https://slack.com/oauth/authorize",
            token_url="https://slack.com/api/oauth.access",  # noqa: S106 -- an address, not a secret
            scopes=[
                "channels:read",
                "groups:read",
                "channels:history",
                "groups:history",
                "chat:write",
                "users:read",
            ],
            allowed_hosts=["slack.com"],
        ),
    },
}


def asks(name: str, key: str) -> bool:
    """Whether the package declares this operation as one that asks first."""
    method, _, _ = key.partition(" ")
    return OVERRIDES[name].get(key, method not in READS)


def written(corpus: Path, name: str, spec: str, auth: Key | OAuth) -> Path:
    """The service file: the spec's address and version, the sign-in, and every operation."""
    document = json.loads((corpus / spec).read_text())
    servers = document.get("servers") or [{}]
    config = RestConfig(url=servers[0]["url"], version=str(document["info"]["version"]), hash="")
    documents = [
        {**one.model_dump(exclude_none=True), "hitl": asks(name, one.key)}
        for one in openapi.cut(document)
    ]
    service = {
        "config": config.model_dump(mode="json", exclude={"hash"}),
        "auth": auth.model_dump(mode="json", exclude_none=True),
        "documents": documents,
    }
    target = HERE / name / "service" / "service.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(service, indent=1) + "\n")
    return target


if __name__ == "__main__":
    corpus = Path(sys.argv[1]).expanduser()
    for name, made in SERVICES.items():
        path = written(corpus, name, made["spec"], made["auth"])
        sys.stdout.write(f"{name}: {path.relative_to(HERE)}\n")
