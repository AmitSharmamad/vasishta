"""The expected set-up of a service: its vendor's latest file, set up as the server cuts one."""

import hashlib
import io
import json
import zipfile
from datetime import UTC, datetime
from urllib.parse import urlsplit

import httpx
from pydantic import JsonValue

from lab.config import TRUTH
from vasishta.world.core.described import Described
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.protocols.rest.openapi import METHODS, cut, parse
from vasishta.world.protocols.rest.references import inline
from vasishta.world.protocols.rest.spec import address, auth
from vasishta.world.security.api.calling import Calling

#: The rule packages are written by, as apps/services.py states it: a read does not ask the
#: user first, a change does, and the method says which.
READS = frozenset({"GET", "HEAD", "OPTIONS"})
#: Headers the server or the client sets itself: a call does not have to name them.
OWN = frozenset({"authorization", "content-type", "accept", "user-agent"})
#: The vendor's file as it was pulled, and what the pull was: its source, its time, its digest.
SPEC = "spec"
PULLED = "pulled.json"
#: The oracle: the expected set-up as a package, the same kind of file an agent writes.
ORACLE = "{service}.agent"
MANIFEST = "manifest.json"
SERVICE = "service/service.json"
#: How long a vendor may take to hand its file over, seconds.
WAIT = 60.0
#: A vendor's operation as its file states it, its path's own parameters gathered into it.
Operation = dict[str, object]


async def pull(source: str) -> bytes:
    """The vendor's file as its source serves it now; an answer that is not a success raises."""
    async with httpx.AsyncClient(follow_redirects=True, timeout=WAIT) as http:
        answer = await http.get(source)
    answer.raise_for_status()
    return answer.content


def kept(service: str, source: str, data: bytes) -> dict[str, JsonValue]:
    """The pulled file under the service's name, the oracle cut from it, and what was pulled."""
    folder = TRUTH / service
    folder.mkdir(parents=True, exist_ok=True)
    (folder / SPEC).write_bytes(data)
    oracle = packed(service, expected(data.decode()))
    (folder / ORACLE.format(service=service)).write_bytes(oracle)
    pulled: dict[str, JsonValue] = {
        "service": service,
        "source": source,
        "at": datetime.now(UTC).isoformat(),
        "sha256": hashlib.sha256(data).hexdigest(),
        "bytes": len(data),
    }
    (folder / PULLED).write_text(json.dumps(pulled, indent=1))
    return pulled


def pulled(service: str) -> dict[str, JsonValue]:
    """What was pulled for the service: its source, its time, its digest."""
    found: dict[str, JsonValue] = json.loads((TRUTH / service / PULLED).read_text())
    return found


def listed(value: object) -> list[object]:
    return value if isinstance(value, list) else []


def operations(spec: dict[str, object]) -> dict[str, Operation]:
    """Every operation of the file by its key, its path's parameters with it, each $ref inlined."""
    paths = inline(spec, spec.get("paths"))
    assert isinstance(paths, dict)
    found: dict[str, Operation] = {}
    for path, item in paths.items():
        for method in METHODS if isinstance(item, dict) else ():
            one = item.get(method)
            if isinstance(one, dict):
                gathered = [*listed(item.get("parameters")), *listed(one.get("parameters"))]
                found[f"{method.upper()} {path}"] = {**one, "parameters": gathered}
    return found


def named(operation: Operation, place: str, *, needed: bool) -> set[str]:
    """The names of an operation's parameters at one place; with needed, only the required ones."""
    return {
        str(one["name"])
        for one in listed(operation["parameters"])
        if isinstance(one, dict) and one.get("in") == place and (one.get("required") or not needed)
    }


def headers(found: dict[str, Operation]) -> list[str]:
    """Every header some operation cannot be called without, but for those a client sets itself."""
    needed = {name for one in found.values() for name in named(one, "header", needed=True)}
    return sorted(name for name in needed if name.lower() not in OWN)


def expected(text: str) -> Described:
    """The service as its vendor's file sets it up: cut as an install cuts it, marked by method."""
    spec = parse(text)
    url = address(spec)
    documents = [
        one.model_copy(update={"hitl": one.key.partition(" ")[0] not in READS}) for one in cut(spec)
    ]
    info = spec.get("info")
    version = str(info.get("version", "0")) if isinstance(info, dict) else "0"
    config = RestConfig(url=url, version=version, hash=hashlib.sha256(text.encode()).hexdigest())
    sign_in = auth(spec, [urlsplit(str(url)).hostname or ""])
    if isinstance(sign_in, Calling):
        # The server's own cut lets no header through; a vendor that needs one on a call is
        # not reached without it, so the expected sign-in names each such header.
        sign_in = sign_in.model_copy(update={"allowed_headers": headers(operations(spec))})
    return Described(config=config, auth=sign_in, documents=documents)


def packed(service: str, set_up: Described) -> bytes:
    """A set-up as a package: a manifest and one service file, as packages are built."""
    manifest = {
        "name": service,
        "version": "1.0.0",
        "description": f"{service}: the expected set-up, cut from the vendor's own file.",
        "service": SERVICE,
    }
    file = {
        "config": set_up.config.model_dump(mode="json", exclude={"hash"}),
        "auth": set_up.auth.model_dump(mode="json", exclude_none=True),
        "documents": [one.model_dump(exclude_none=True) for one in set_up.documents],
    }
    held = io.BytesIO()
    with zipfile.ZipFile(held, "w", zipfile.ZIP_DEFLATED) as out:
        out.writestr(MANIFEST, json.dumps(manifest, indent=1))
        out.writestr(SERVICE, json.dumps(file))
    return held.getvalue()


def read(service: str) -> Described:
    """The expected set-up of a service whose file was pulled."""
    return expected((TRUTH / service / SPEC).read_text())
