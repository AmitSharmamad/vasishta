"""A package into the world: its service published, its app unpacked and registered; and out."""

import shutil
from pathlib import Path

from psycopg import AsyncConnection

from vasishta.config import Config
from vasishta.host import Host
from vasishta.world.apps import registry
from vasishta.world.apps.registry import App
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.manifest import APP, Manifest, Package
from vasishta.world.services.publish import Installed, published
from vasishta.world.services.service import Service, plain


def as_app(manifest: Manifest) -> App:
    """The row a package's app half makes, under the package's name and version."""
    half = manifest.app
    assert half is not None
    return App(
        name=manifest.name,
        description=manifest.description,
        opens=half.opens,
        default_for=half.default_for,
        control=half.control,
        version=manifest.version,
        entry=half.entry.removeprefix(APP),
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


async def installed[Row](
    host: Host, connection: AsyncConnection[Row], package: Package
) -> Installed:
    """Both halves under one name: the service published as any is, the app registered and kept."""
    if package.service is not None:
        text = package.service.text
        await published(host, connection, package.name, package.service.described(), text)
    if package.manifest.app is not None:
        await registry.installed(host, connection, as_app(package.manifest))
        unpacked(host.config, package.name, package.app)
    return summary(package, written=True)


async def removed[Row](config: Config, connection: AsyncConnection[Row], name: str) -> None:
    """The service row, the app row and the unpacked files; a name with neither refuses."""
    had_app = await registry.removed(connection, name)
    try:
        await Service.remove(connection, name)
    except Refused:
        if not had_app:
            raise
    shutil.rmtree(config.apps / name, ignore_errors=True)
    shutil.rmtree(config.tools / name, ignore_errors=True)
