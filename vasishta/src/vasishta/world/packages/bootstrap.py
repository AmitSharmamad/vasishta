"""The default packages: shipped beside this file, installed at boot, never uninstalled."""

import io
import logging
import zipfile
from pathlib import Path

from psycopg import AsyncConnection
from psycopg.errors import CheckViolation

from vasishta.host import Connections, Host
from vasishta.world.apps import registry
from vasishta.world.core.refusals import Refused
from vasishta.world.packages.install import installed
from vasishta.world.packages.manifest import Package, opened

FOLDER = Path(__file__).with_name("defaults")
LOG = logging.getLogger(__name__)


def packed(folder: Path) -> bytes:
    """A default package's folder as the zip a .agent file is, so it opens as any package does."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for path in sorted(folder.rglob("*")):
            if path.is_file():
                archive.writestr(path.relative_to(folder).as_posix(), path.read_bytes())
    return buffer.getvalue()


def folders(folder: Path) -> list[Path]:
    """One folder per default package, named for it."""
    return sorted(one for one in folder.iterdir() if one.is_dir())


def shipped(folder: Path, limit: int) -> list[Package]:
    """Every default package in the folder, each checked as an installed package is.

    One that does not open is left out and logged; the others still install.
    """
    packages = []
    for one in folders(folder):
        try:
            packages.append(opened(packed(one), limit))
        except Refused as error:
            LOG.exception("the default package %s does not open: %s", one.name, error.message)
    return packages


async def bootstrapped[Row](host: Host, connection: AsyncConnection[Row]) -> list[str]:
    """Each default package missing or at another version installed; the names written.

    A default the server no longer ships is removed.
    """
    rows = await registry.listed(connection)
    held = {one.name: one.version for one in rows if one.origin == "default"}
    written = []
    for package in shipped(FOLDER, host.config.package_bytes):
        if held.get(package.name) != package.manifest.version:
            await installed(host, connection, package, "default")
            written.append(package.name)
    await registry.retired(connection, [one.name for one in folders(FOLDER)])
    return written


async def bootstrapped_at_boot(host: Host, connections: Connections) -> None:
    """At boot; the embedder not answering leaves the table as it was until the next boot.

    A database made before origin took default refuses the rows: it boots without the defaults.
    """
    try:
        async with connections() as connection:
            await bootstrapped(host, connection)
    except Refused:
        return
    except CheckViolation:
        LOG.exception("world.apps refuses origin default: this database predates the defaults")
