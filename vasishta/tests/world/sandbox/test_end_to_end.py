"""REST to sandbox and back, every media kind: made inside, served, kept, opened again inside."""

import json
from dataclasses import dataclass, field
from pathlib import Path
from uuid import uuid4

import pytest
from pydantic import HttpUrl

from tests.conftest import Connection
from tests.world.fakes import Receive, Scope, Send, body_of, host_for, reply
from vasishta.agent.http.users import USER
from vasishta.agent.tools.world.python import python
from vasishta.agent.tools.world.rest import rest
from vasishta.host import Host
from vasishta.world.protocols.rest.call import RestCall
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.sandbox.files import File, read
from vasishta.world.sandbox.run import PythonCall
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Service

#: Small, so every text body too becomes a file on the way back.
RESPONSE_CHARS = 1_000

MAKE = """
import json, os, wave, zipfile
from PIL import Image
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from openpyxl import Workbook
out = os.environ["OUT"]
at = lambda name: os.path.join(out, name)
image = Image.new("RGB", (8, 8), (0, 128, 255))
for name in ("image.png", "image.jpg", "image.gif", "image.webp", "image.bmp"):
    image.save(at(name))
with wave.open(at("sound.wav"), "wb") as sound:
    sound.setnchannels(1); sound.setsampwidth(2); sound.setframerate(8000)
    sound.writeframes(b"\\x00\\x00" * 8000)
book = Workbook(); book.active["A1"] = "forty-two"; book.save(at("table.xlsx"))
plt.figure(); plt.plot([1, 2, 3]); plt.savefig(at("chart.pdf")); plt.savefig(at("chart.svg"))
with zipfile.ZipFile(at("archive.zip"), "w") as archive:
    archive.writestr("inside.txt", "hello")
open(at("data.csv"), "w").write("a,b\\n" + "1,2\\n" * 600)
open(at("notes.md"), "w").write("# notes\\n" + "line\\n" * 600)
open(at("text.txt"), "w").write("word " * 600)
json.dump({"rows": list(range(600))}, open(at("big.json"), "w"))
open(at("clip.mp4"), "wb").write(os.urandom(2 * 1024 * 1024))
open(at("video.webm"), "wb").write(os.urandom(4096))
print("made")
"""

OPEN = """
import csv, json, os, wave, zipfile
from PIL import Image
from openpyxl import load_workbook
from pypdf import PdfReader
kept = json.loads(os.environ["KEPT"])
for name, path in kept.items():
    if name.startswith("image"):
        with Image.open(path) as image:
            print(name, image.format, image.size)
    elif name == "sound.wav":
        with wave.open(path) as sound:
            print(name, sound.getframerate(), sound.getnframes())
    elif name == "table.xlsx":
        print(name, load_workbook(path).active["A1"].value)
    elif name == "chart.pdf":
        print(name, len(PdfReader(path).pages))
    elif name == "archive.zip":
        print(name, zipfile.ZipFile(path).read("inside.txt").decode())
    elif name == "data.csv":
        print(name, sum(1 for _ in csv.reader(open(path))))
    elif name == "big.json":
        print(name, len(json.load(open(path))["rows"]))
    elif name == "chart.svg":
        print(name, open(path).read(5))
    else:
        print(name, os.path.getsize(path))
"""

EXPECTED = {
    "image.png": "PNG (8, 8)",
    "image.jpg": "JPEG (8, 8)",
    "image.gif": "GIF (8, 8)",
    "image.webp": "WEBP (8, 8)",
    "image.bmp": "BMP (8, 8)",
    "sound.wav": "8000 8000",
    "table.xlsx": "forty-two",
    "chart.pdf": "1",
    "archive.zip": "hello",
    "data.csv": "601",
    "big.json": "600",
    "chart.svg": "<?xml",
}


@dataclass
class Vendor:
    """Serves whatever the first run made, by name, with the type the sandbox reported."""

    served: dict[str, tuple[str, bytes]] = field(default_factory=dict)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        await body_of(receive)
        content_type, payload = self.served[str(scope["path"]).removeprefix("/")]
        await reply(send, 200, content_type.encode(), payload)


@pytest.fixture
async def host(connection: Connection, encryption: Encryption, vendor: Vendor) -> Host:
    config = RestConfig(url=HttpUrl("http://localhost"), version="1", hash="h")
    service = await Service.install(connection, "media", config, None)
    await Auth.write(connection, service.id, "api", Public(allowed_hosts=["localhost"]))
    return host_for(vendor.app, encryption, response_chars=RESPONSE_CHARS)


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


async def test_every_media_kind_survives_the_round_trip(
    host: Host, connection: Connection, vendor: Vendor
) -> None:
    made = await python(host, connection, USER, PythonCall(code=MAKE))
    assert (made.exit_code, made.stdout, made.stderr) == (0, "made\n", "")
    assert {f.name for f in made.files} == set(EXPECTED) | {
        "notes.md",
        "text.txt",
        "clip.mp4",
        "video.webm",
    }
    for file in made.files:
        assert file.name is not None
        vendor.served[file.name] = (file.content_type, read(host.config, file.path))
    kept: dict[str, File] = {}
    for name in vendor.served:
        response = await rest(
            host, connection, uuid4(), RestCall(service="media", method="GET", endpoint=f"/{name}")
        )
        assert response.body is None, name
        assert response.file is not None, name
        assert response.file.content_type == vendor.served[name][0], name
        kept[name] = response.file
    assert {name: f.bytes for name, f in kept.items()} == {f.name: f.bytes for f in made.files}
    assert {name: Path(f.path).suffix for name, f in kept.items()} == {
        name: Path(name).suffix for name in kept
    }
    paths = json.dumps({name: f.path for name, f in kept.items()})
    code = f"import os\nos.environ['KEPT'] = {paths!r}\n{OPEN}"
    opened = await python(host, connection, USER, PythonCall(code=code))
    assert (opened.exit_code, opened.stderr) == (0, "")
    said = dict(line.split(" ", 1) for line in opened.stdout.splitlines())
    assert {name: said[name] for name in EXPECTED} == EXPECTED
    assert said["clip.mp4"] == str(2 * 1024 * 1024)
    assert said["video.webm"] == "4096"
    for path in {Path(f.path).name for f in [*made.files, *kept.values()]}:
        (host.config.files / path).unlink()
    assert not any(host.config.files.iterdir())
    assert not any(host.config.out.iterdir())
