"""The marketplace's catalog: read from its address and kept, each package's standing, its file."""

import hashlib
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import httpx
from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel, ValidationError

from vasishta.host import Host
from vasishta.world.apps import registry
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.manifest import faults
from vasishta.world.sandbox.files import File, stage

#: The one file at the marketplace's address that lists every package.
FILE = "catalog.json"
#: The type a package is kept under: a .agent file is a zip.
ZIP = "application/zip"
HASHES = "SELECT name, config ->> 'hash' AS hash FROM world.services WHERE state = 'current'"
#: How a package stands against what is installed.
Standing = Literal["none", "installed", "update"]


class ServiceListed(BaseModel):
    """What a package's service brings: its sign-in, its documents, its file's digest."""

    model_config = {"frozen": True}

    auth: str
    documents: int
    #: sha256:<hex> of the service file, which an installed service's hash is compared with.
    sha256: str | None = None


class AppListed(BaseModel):
    """What a package's app brings: the types it opens, and those it opens by default."""

    model_config = {"frozen": True}

    opens: list[str]
    default_for: list[str] = []


class Listed(BaseModel):
    """One package as the catalog lists it: its manifest's words, its halves, and its file."""

    model_config = {"frozen": True}

    name: str
    version: str
    description: str
    domain: str | None = None
    service: ServiceListed | None = None
    app: AppListed | None = None
    file: str
    bytes: int
    sha256: str


class Catalog(BaseModel):
    """catalog.json: every package once, at its latest version."""

    model_config = {"frozen": True}

    packages: list[Listed]


class Shown(Listed):
    """A package as a route answers it: as listed, and how it stands here."""

    standing: Standing


@dataclass
class Kept:
    """The catalog as it was last read, and when; none until the first read."""

    catalog: Catalog | None = None
    at: float = 0.0


def stored(folder: Path, path: str) -> bytes:
    """One file of a marketplace kept in a folder here; none there, or one outside it, refuses."""
    root = folder.resolve()
    found = (root / path).resolve()
    if not found.is_relative_to(root) or not found.is_file():
        raise Refused(Refusal.UNREACHABLE, f"the marketplace has no file at {path}")
    return found.read_bytes()


async def got(host: Host, path: str) -> bytes:
    """One file under the marketplace's address; an address that does not give it refuses."""
    address, key = host.config.marketplace, host.config.marketplace_key
    if address is None:
        raise Refused(Refusal.UNREACHABLE, "the marketplace has no address set")
    if isinstance(address, Path):
        return stored(address, path)
    headers = {"Authorization": f"Bearer {key.get_secret_value()}"} if key else {}
    url = f"{str(address).rstrip('/')}/{path}"
    try:
        answer = await host.http.get(url, headers=headers)
    except httpx.TransportError as error:
        message = f"the marketplace did not answer: {error}"
        raise Refused(Refusal.UNREACHABLE, message) from error
    if answer.status_code != httpx.codes.OK:
        message = f"the marketplace answered HTTP {answer.status_code} for {path}"
        raise Refused(Refusal.UNREACHABLE, message)
    return answer.content


async def refreshed(host: Host, kept: Kept) -> Catalog:
    """The catalog read now and kept; one that does not read leaves what was kept."""
    raw = await got(host, FILE)
    try:
        catalog = Catalog.model_validate_json(raw)
    except ValidationError as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"{FILE}: {faults(error)}") from error
    kept.catalog, kept.at = catalog, host.now()
    return catalog


async def current(host: Host, kept: Kept) -> Catalog:
    """The kept catalog, read again once it is stale; a failed read answers the kept one."""
    held = kept.catalog
    if held is not None and host.now() - kept.at <= host.config.marketplace_fresh_s:
        return held
    try:
        return await refreshed(host, kept)
    except Refused:
        if held is None:
            raise
        return held


def named(catalog: Catalog, name: str) -> Listed:
    """The package of that name; one the catalog does not list refuses."""
    for listed in catalog.packages:
        if listed.name == name:
            return listed
    raise Refused(Refusal.UNKNOWN_SERVICE, f"the marketplace has no package named {name}")


def matching(catalog: Catalog, q: str, domain: str) -> list[Listed]:
    """The packages whose name or description contains q, in the domain when one is given."""
    words = q.lower()
    return [
        listed
        for listed in catalog.packages
        if words in f"{listed.name} {listed.description}".lower() and domain in ("", listed.domain)
    ]


def standing(listed: Listed, hashes: dict[str, str], versions: dict[str, str | None]) -> Standing:
    """Installed when its service or its app is in; update when either is not the catalog's."""
    name = listed.name
    if name not in hashes and name not in versions:
        return "none"
    digest = None if listed.service is None else listed.service.sha256
    same = digest in (None, f"sha256:{hashes.get(name)}")
    return "installed" if same and versions.get(name) in (None, listed.version) else "update"


async def shown[Row](connection: AsyncConnection[Row], packages: list[Listed]) -> list[Shown]:
    """Each package with its standing, from the installed services' hashes and apps' versions."""
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(HASHES)
        hashes = {row["name"]: row["hash"] for row in await cursor.fetchall()}
    apps = await registry.listed(connection)
    versions = {app.name: app.version for app in apps if app.origin == "package"}
    return [
        Shown(**listed.model_dump(), standing=standing(listed, hashes, versions))
        for listed in packages
    ]


async def file(host: Host, listed: Listed) -> File:
    """The package's file kept in the sandbox's files, its size and digest the catalog's."""
    if listed.bytes > host.config.package_bytes:
        raise Refused(Refusal.TOO_LARGE, f"{listed.file} is over the package size limit")
    data = await got(host, listed.file)
    digest = f"sha256:{hashlib.sha256(data).hexdigest()}"
    if (len(data), digest) != (listed.bytes, listed.sha256):
        message = f"{listed.file} is not the file the catalog lists"
        raise Refused(Refusal.PAYLOAD_INVALID, message)
    return stage(host.config, data, ZIP, Path(listed.file).name)
