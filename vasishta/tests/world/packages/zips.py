"""Packages made in memory for the tests: a manifest and files, zipped as a .agent file is."""

import hashlib
import io
import json
import zipfile

SERVICE = {
    "config": {"tool": "rest", "url": "https://api.example.test/v1", "version": "7"},
    "auth": {
        "type": "key",
        "place": "header",
        "name": "Authorization",
        "prefix": "Bearer",
        "allowed_hosts": ["api.example.test"],
    },
    "documents": [
        {
            "key": "GET /things",
            "searchable": "List things",
            "content": "GET /things",
            "hitl": False,
        },
        {
            "key": "POST /things",
            "searchable": "Make a thing",
            "content": "POST /things {name}",
            "hitl": True,
        },
    ],
}
PAGE = b"<!doctype html><script src='app.js'></script>"
SCRIPT = b"parent.postMessage({kind: 'ready'}, '*')"
APP = {
    "entry": "app/index.html",
    "opens": ["things", "application/x-thing"],
    "default_for": ["things"],
}
MANIFEST = {
    "name": "things",
    "version": "1.2.0",
    "description": "Things: a list of them, and a window that shows one.",
    "service": "service/service.json",
    "app": APP,
}
#: Commands any machine has: the first leaves a mark where it ran, the second copies it out.
BACKEND = {"run": "touch started", "stop": "cp started ../../stopped"}
COMPOSE = b"services: {}"
FILES = {
    "service/service.json": json.dumps(SERVICE).encode(),
    "app/index.html": PAGE,
    "app/app.js": SCRIPT,
}


def digest(data: bytes) -> str:
    return f"sha256:{hashlib.sha256(data).hexdigest()}"


def packed(manifest: object | None, files: dict[str, bytes] = FILES) -> bytes:
    """A zip of the files, with the manifest as JSON at the root when one is given."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        if manifest is not None:
            archive.writestr("manifest.json", json.dumps(manifest))
        for name, data in files.items():
            archive.writestr(name, data)
    return buffer.getvalue()


def manifest(**changes: object) -> dict[str, object]:
    """The whole manifest with some fields changed; None drops a field."""
    made = {**MANIFEST, **changes}
    return {key: value for key, value in made.items() if value is not None}
