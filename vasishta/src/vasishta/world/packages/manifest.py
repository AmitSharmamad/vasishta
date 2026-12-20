"""A .agent file read whole: manifest.json, a service file, an app's files, a backend's files."""

import hashlib
import io
import json
import zipfile
from dataclasses import dataclass
from typing import Self

from pydantic import BaseModel, Field, JsonValue, ValidationError, field_validator, model_validator

from vasishta.world.apps.registry import ROUTE
from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.registry import AuthConfig
from vasishta.world.services.registry import ServiceConfig
from vasishta.world.services.service import plain

MANIFEST = "manifest.json"
APP = "app/"
SERVICE = "service/"
BACKEND = "backend/"
DIGITS = set("0123456789.")


class AppHalf(BaseModel):
    """The app of a package: its window, its icon, the types it opens, and how it works."""

    model_config = {"frozen": True, "extra": "forbid"}

    #: The file its window loads, under app/; a default package names a desktop address instead.
    entry: str
    opens: list[str] = []
    default_for: list[str] = []
    control: dict[str, JsonValue] | None = None
    icon: str | None = None
    #: How the app works, for the agent: what it opens and how to use it. None keeps the package's.
    description: str | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def whole(self) -> Self:
        if not self.entry.startswith((APP, ROUTE)):
            message = f"entry is a file under {APP}, or a desktop address starting with {ROUTE}"
            raise ValueError(message)
        if self.icon is not None and not self.icon.startswith(APP):
            message = f"icon is a file under {APP}"
            raise ValueError(message)
        if set(self.default_for) - set(self.opens):
            message = "default_for names only types in opens"
            raise ValueError(message)
        return self


class BackendHalf(BaseModel):
    """The backend of a package: the commands that start and stop it, run in its backend/ folder."""

    model_config = {"frozen": True, "extra": "forbid"}

    #: Run as the package installs; it ends once the backend answers: `docker compose up --wait`.
    run: str = Field(min_length=1)
    #: Run as the package is uninstalled.
    stop: str = Field(min_length=1)


class Manifest(BaseModel):
    """manifest.json: the one name for everything the package installs, and its halves."""

    model_config = {"frozen": True, "extra": "forbid"}

    name: str
    version: str
    description: str = Field(min_length=1)
    service: str | None = None
    app: AppHalf | None = None
    backend: BackendHalf | None = None
    files: dict[str, str] | None = None

    @field_validator("name")
    @classmethod
    def named(cls, name: str) -> str:
        return plain(name)

    @field_validator("version")
    @classmethod
    def numbered(cls, version: str) -> str:
        if not version or set(version) - DIGITS or "." in (version[0], version[-1]):
            message = "a version is digits and dots, as 1.0.0"
            raise ValueError(message)
        return version

    @model_validator(mode="after")
    def halved(self) -> Self:
        if self.service is None and self.app is None:
            message = "a package has a service, an app, or both"
            raise ValueError(message)
        if self.service is not None and not self.service.startswith(SERVICE):
            message = f"service is a file under {SERVICE}"
            raise ValueError(message)
        return self


class ServiceFile(BaseModel):
    """The service half as a plug would describe it, written by hand: config, auth, documents."""

    model_config = {"frozen": True}

    config: ServiceConfig
    auth: AuthConfig
    documents: list[Document] = Field(min_length=1)

    @model_validator(mode="before")
    @classmethod
    def hashed(cls, data: object) -> object:
        """The config's hash is the installer's to set, so a file may leave it out."""
        if isinstance(data, dict) and isinstance(data.get("config"), dict):
            return {**data, "config": {"hash": "", **data["config"]}}
        return data

    @model_validator(mode="after")
    def marked(self) -> Self:
        """Every document says whether a call asks the user first; a missing hitl refuses."""
        unsaid = [one.key for one in self.documents if "hitl" not in one.model_fields_set]
        if unsaid:
            message = f"these documents do not say their hitl: {', '.join(unsaid)}"
            raise ValueError(message)
        return self


@dataclass(frozen=True)
class ServiceHalf:
    file: ServiceFile
    text: str

    def described(self) -> Described:
        """As the plugs give it, the config's hash being the file's own."""
        digest = hashlib.sha256(self.text.encode()).hexdigest()
        config = self.file.config.model_copy(update={"hash": digest})
        return Described(config=config, auth=self.file.auth, documents=self.file.documents)


@dataclass(frozen=True)
class Package:
    """A package read whole: its manifest, its service half, its app's and backend's files."""

    manifest: Manifest
    service: ServiceHalf | None
    app: dict[str, bytes]
    backend: dict[str, bytes]

    @property
    def name(self) -> str:
        return self.manifest.name


def faults(error: ValidationError) -> str:
    return "; ".join(
        f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
        for one in error.errors()
    )


def parsed[Model: BaseModel](kind: type[Model], raw: bytes | None, where: str) -> Model:
    """A JSON file of the package as its model; a missing or malformed one refuses by name."""
    if raw is None:
        raise Refused(Refusal.PAYLOAD_INVALID, f"the package has no {where}")
    try:
        return kind.model_validate(json.loads(raw))
    except ValidationError as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"{where}: {faults(error)}") from error
    except (UnicodeDecodeError, ValueError) as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"{where} is not JSON") from error


def placed(held: dict[str, bytes]) -> None:
    """Every file is the manifest or under app/, service/ or backend/, and no path climbs out."""
    for name in held:
        parts = name.split("/")
        stray = name != MANIFEST and not name.startswith((APP, SERVICE, BACKEND))
        if stray or ".." in parts or "" in parts:
            message = f"{name} is outside {MANIFEST}, {APP}, {SERVICE} and {BACKEND}"
            raise Refused(Refusal.PAYLOAD_INVALID, message)


def checked(manifest: Manifest, held: dict[str, bytes]) -> None:
    """Each digest the manifest gives matches the file it names."""
    for path, digest in (manifest.files or {}).items():
        data = held.get(path)
        if data is None or digest != f"sha256:{hashlib.sha256(data).hexdigest()}":
            raise Refused(Refusal.PAYLOAD_INVALID, f"{path} does not match its digest")


def service_of(manifest: Manifest, held: dict[str, bytes]) -> ServiceHalf | None:
    if manifest.service is None:
        return None
    raw = held.get(manifest.service)
    file = parsed(ServiceFile, raw, manifest.service)
    assert raw is not None
    return ServiceHalf(file, raw.decode())


def app_of(manifest: Manifest, held: dict[str, bytes]) -> dict[str, bytes]:
    if manifest.app is None:
        return {}
    for path in (manifest.app.entry, manifest.app.icon):
        if path is not None and path.startswith(APP) and path not in held:
            raise Refused(Refusal.PAYLOAD_INVALID, f"the package has no {path}")
    return {path: data for path, data in held.items() if path.startswith(APP)}


def backend_of(manifest: Manifest, held: dict[str, bytes]) -> dict[str, bytes]:
    if manifest.backend is None:
        return {}
    return {path: data for path, data in held.items() if path.startswith(BACKEND)}


def opened(data: bytes, limit: int) -> Package:
    """The zip read whole, every file checked against the manifest; over the limit refuses."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = [one for one in archive.infolist() if not one.is_dir()]
            if sum(one.file_size for one in entries) > limit:
                raise Refused(Refusal.TOO_LARGE, "the package unpacks over the size limit")
            held = {one.filename: archive.read(one) for one in entries}
    except zipfile.BadZipFile as error:
        raise Refused(Refusal.PAYLOAD_INVALID, "a package is a zip file") from error
    placed(held)
    manifest = parsed(Manifest, held.get(MANIFEST), MANIFEST)
    checked(manifest, held)
    return Package(
        manifest, service_of(manifest, held), app_of(manifest, held), backend_of(manifest, held)
    )
