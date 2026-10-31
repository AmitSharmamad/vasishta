"""Real services on the internet serving media: kept by REST, opened in the sandbox. Online."""

import json
from uuid import uuid4

import httpx
import pytest
from pydantic import HttpUrl

from tests.conftest import Connection
from tests.world.fakes import Outcomes, host_with
from vasishta.agent.http.users import USER
from vasishta.agent.tools.world.python import python
from vasishta.agent.tools.world.rest import rest
from vasishta.host import Host
from vasishta.world.protocols.rest.call import RestCall
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.protocols.rest.result import Response
from vasishta.world.sandbox.files import File
from vasishta.world.sandbox.run import PythonCall
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Service

SERVICES = {
    "httpbin": "https://httpbin.org",
    "rawgithub": "https://raw.githubusercontent.com",
    "github": "https://api.github.com",
}
XLSX = "/pandas-dev/pandas/main/pandas/tests/io/data/excel/test1.xlsx"
OPEN = """
import json, os
from PIL import Image
from openpyxl import load_workbook
kept = json.loads(os.environ["KEPT"])
for name, path in kept.items():
    if name.startswith("image"):
        with Image.open(path) as image:
            print(name, image.format)
    elif name == "sheet":
        print(name, load_workbook(path).sheetnames[0])
    else:
        print(name, os.path.getsize(path))
"""


@pytest.fixture
async def host(connection: Connection, encryption: Encryption) -> Host:
    for name, url in SERVICES.items():
        config = RestConfig(url=HttpUrl(url), version="1", hash="h")
        service = await Service.install(connection, name, config, None)
        host = HttpUrl(url).host or ""
        await Auth.write(connection, service.id, "api", Public(allowed_hosts=[host]))
    return host_with(httpx.AsyncClient(follow_redirects=False), encryption, Outcomes())


async def get(host: Host, connection: Connection, service: str, endpoint: str) -> Response:
    call = RestCall(service=service, method="GET", endpoint=endpoint)
    return await rest(host, connection, uuid4(), call)


async def kept_media(host: Host, connection: Connection) -> dict[str, File]:
    """Five bodies from two real services, every one kept as a file with its type."""
    responses = {
        "image_png": await get(host, connection, "httpbin", "/image/png"),
        "image_jpeg": await get(host, connection, "httpbin", "/image/jpeg"),
        "image_webp": await get(host, connection, "httpbin", "/image/webp"),
        "bytes": await get(host, connection, "httpbin", "/bytes/2048"),
        "sheet": await get(host, connection, "rawgithub", XLSX),
    }
    files: dict[str, File] = {}
    for name, response in responses.items():
        assert response.status == 200, name
        assert response.file is not None, name
        files[name] = response.file
    assert [files[n].content_type for n in ("image_png", "image_jpeg", "image_webp")] == [
        "image/png",
        "image/jpeg",
        "image/webp",
    ]
    assert (files["sheet"].name, files["sheet"].path[-5:]) == ("test1.xlsx", ".xlsx")
    return files


async def test_media_from_real_services_is_kept_and_opens_inside(
    host: Host, connection: Connection
) -> None:
    files = await kept_media(host, connection)
    paths = json.dumps({name: file.path for name, file in files.items()})
    opened = await python(
        host,
        connection,
        USER,
        PythonCall(code=f"import os\nos.environ['KEPT'] = {paths!r}\n{OPEN}"),
    )
    assert (opened.exit_code, opened.stderr) == (0, "")
    said = dict(line.split(" ", 1) for line in opened.stdout.splitlines())
    assert {k: said[k] for k in ("image_png", "image_jpeg", "image_webp", "bytes")} == {
        "image_png": "PNG",
        "image_jpeg": "JPEG",
        "image_webp": "WEBP",
        "bytes": "2048",
    }
    assert said["sheet"]
    inside = "/repos/pandas-dev/pandas/contents/pandas/tests/io/data/excel/test1.xlsx"
    listing = await get(host, connection, "github", inside)
    assert listing.status == 200
    for file in files.values():
        (host.config.files / file.path.rsplit("/", 1)[-1]).unlink()
    if listing.file is not None:
        assert listing.file.content_type == "application/json"
        assert listing.file.path.endswith(".xlsx")
        (host.config.files / listing.file.path.rsplit("/", 1)[-1]).unlink()
    assert not any(host.config.files.iterdir())
