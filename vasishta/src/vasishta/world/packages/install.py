"""A package into the world: its backend started, its service published, its app kept; and out.

Installed again, its config and sign-in stay; a default package alone opens a desktop address.
"""

import shutil
from pathlib import Path
from uuid import UUID

from psycopg import AsyncConnection

from vasishta.config import Config
from vasishta.host import Host
from vasishta.world.apps import registry
from vasishta.world.apps.registry import ROUTE, App, Origin
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.backend import started, stopped
from vasishta.world.packages.manifest import APP, Manifest, Package, ServiceHalf
from vasishta.world.services.publish import Installed, indexed, published
from vasishta.world.services.service import Service, plain


def as_app(manifest: Manifest, service_id: UUID | None) -> App:
    """The row a package's app half makes, under the package's name and version."""
    half = manifest.app
    assert half is not None
    return App(
        name=manifest.name,
        description=manifest.description if half.description is None else half.description,
        opens=half.opens,
        default_for=half.default_for,
        control=half.control,
        version=manifest.version,
        entry=half.entry.removeprefix(APP),
        icon=None if half.icon is None else half.icon.removeprefix(APP),
        service_id=service_id,
    )


def summary(package: Package, *, written: bool) -> Installed:
    service = package.service
    return Installed(
        name=package.name,
        auth="none" if service is None else service.file.auth.type,
        documents=0 if service is None else len(service.file.documents),
        written=written,
        version=package.manifest.version,
        app=package.manifest.app is not None,
    )


def unpacked(config: Config, name: str, files: dict[str, bytes]) -> None:
    """The app's files under the apps folder, replacing whatever an earlier version left."""
    root = config.apps / name
    shutil.rmtree(root, ignore_errors=True)
    for path, data in files.items():
        target = root / path.removeprefix(APP)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)


def located(config: Config, name: str, path: str) -> Path:
    """The unpacked file a package's window asks for; a name or path outside apps/<name> refuses."""
    try:
        plain(name)
    except ValueError as error:
        raise Refused(Refusal.MALFORMED_CALL, f"no package named {name}: {error}") from error
    root = (config.apps / name).resolve()
    found = (root / path).resolve()
    if not found.is_relative_to(root) or not found.is_file():
        raise Refused(Refusal.MALFORMED_CALL, f"no file at /apps/{name}/{path}")
    return found


async def defaults[Row](connection: AsyncConnection[Row]) -> set[str]:
    """The names of the default packages installed."""
    return {one.name for one in await registry.listed(connection) if one.origin == "default"}


async def allowed[Row](connection: AsyncConnection[Row], package: Package) -> None:
    """A package that is not default refuses a desktop address, and a default package's name."""
    half = package.manifest.app
    if half is not None and half.entry.startswith(ROUTE):
        raise Refused(Refusal.NOT_ALLOWED, "only a default package opens a desktop address")
    if package.name in await defaults(connection):
        raise Refused(Refusal.NOT_ALLOWED, f"{package.name} is a default package's name")


async def installed[Row](
    host: Host, connection: AsyncConnection[Row], package: Package, origin: Origin = "package"
) -> Installed:
    """Every half under one name: the backend started, the service written, the app kept."""
    if origin != "default":
        await allowed(connection, package)
    if package.manifest.backend is not None:
        await started(host.config, package)
    half = package.manifest.app
    service_id = None
    if package.service is not None:
        service_id = await serviced(host, connection, package.name, package.service)
    if half is not None:
        await registry.installed(host, connection, as_app(package.manifest, service_id), origin)
    if package.app:
        unpacked(host.config, package.name, package.app)
    return summary(package, written=True)


async def serviced[Row](
    host: Host, connection: AsyncConnection[Row], name: str, half: ServiceHalf
) -> UUID:
    """A new name published whole; an installed one keeps its config and sign-in.

    Its spec, its hash and its documents are replaced.
    """
    described = half.described()
    try:
        held = await Service.get(connection, name)
    except Refused:
        await published(host, connection, name, described, half.text)
        return (await Service.get(connection, name)).id
    config = held.config.model_copy(update={"hash": described.config.model_dump()["hash"]})
    service = await Service.install(connection, name, config, half.text)
    await indexed(host, connection, service.id, described)
    return service.id


async def removed[Row](config: Config, connection: AsyncConnection[Row], name: str) -> None:
    """The service row, the app row, the backend and the unpacked files; a name with none refuses.

    A default package is never removed.
    """
    if name in await defaults(connection):
        raise Refused(Refusal.NOT_ALLOWED, f"{name} is a default package and is never uninstalled")
    had_app = await registry.removed(connection, name)
    try:
        await Service.remove(connection, name)
    except Refused:
        if not had_app:
            raise
    await stopped(config, name)
    shutil.rmtree(config.apps / name, ignore_errors=True)
    shutil.rmtree(config.tools / name, ignore_errors=True)
