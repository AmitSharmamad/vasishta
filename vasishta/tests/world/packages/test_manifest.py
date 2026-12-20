"""A package opens whole from its zip, and every way it can be malformed refuses by name."""

import hashlib
import json

import pytest

from tests.world.packages.zips import (
    APP,
    BACKEND,
    COMPOSE,
    FILES,
    PAGE,
    SCRIPT,
    SERVICE,
    digest,
    manifest,
    packed,
)
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.manifest import opened

LIMIT = 1024 * 1024


def refused(data: bytes, limit: int = LIMIT) -> Refused:
    with pytest.raises(Refused) as caught:
        opened(data, limit)
    return caught.value


def test_a_package_with_both_halves_opens_whole() -> None:
    package = opened(packed(manifest()), LIMIT)
    assert package.name == "things"
    assert package.manifest.version == "1.2.0"
    assert package.service is not None
    assert package.service.file.config.tool == "rest"
    assert package.service.file.auth.type == "key"
    assert [d.key for d in package.service.file.documents] == ["GET /things", "POST /things"]
    assert package.app == {"app/index.html": PAGE, "app/app.js": SCRIPT}
    assert package.manifest.app is not None
    assert package.manifest.app.entry == "app/index.html"


def test_the_service_half_is_described_with_the_file_hash() -> None:
    package = opened(packed(manifest()), LIMIT)
    assert package.service is not None
    described = package.service.described()
    expected = hashlib.sha256(FILES["service/service.json"]).hexdigest()
    assert described.config.model_dump()["hash"] == expected
    assert str(described.config.model_dump()["url"]) == "https://api.example.test/v1"
    assert len(described.documents) == 2


def test_a_package_may_be_a_service_alone_or_an_app_alone() -> None:
    service_only = opened(
        packed(manifest(app=None), {"service/service.json": FILES["service/service.json"]}), LIMIT
    )
    assert service_only.service is not None
    assert service_only.app == {}
    app_only = opened(packed(manifest(service=None), {"app/index.html": PAGE}), LIMIT)
    assert app_only.service is None
    assert app_only.app == {"app/index.html": PAGE}


def test_digests_are_checked_when_the_manifest_gives_them() -> None:
    files = {path: digest(data) for path, data in FILES.items()}
    assert opened(packed(manifest(files=files)), LIMIT).manifest.files == files
    wrong = {**files, "app/app.js": digest(b"other")}
    assert "app/app.js does not match" in refused(packed(manifest(files=wrong))).message
    missing = {"app/none.js": digest(b"")}
    assert "app/none.js does not match" in refused(packed(manifest(files=missing))).message


def test_a_document_that_does_not_say_its_hitl_refuses_by_key() -> None:
    silent = {"key": "GET /things", "searchable": "List things", "content": "GET /things"}
    service = json.dumps({**SERVICE, "documents": [silent]}).encode()
    files = {**FILES, "service/service.json": service}
    assert "do not say their hitl: GET /things" in refused(packed(manifest(), files)).message


def test_what_is_not_a_package_refuses_by_name() -> None:
    assert refused(b"not a zip").message == "a package is a zip file"
    assert refused(packed(None)).message == "the package has no manifest.json"
    broken = {**FILES, "manifest.json": b"["}
    assert "manifest.json is not JSON" in refused(packed(None, broken)).message
    assert refused(packed(manifest()), limit=10).refusal == Refusal.TOO_LARGE


def test_a_manifest_keeps_its_rules() -> None:
    assert "a service, an app, or both" in refused(packed(manifest(service=None, app=None))).message
    assert "lowercase" in refused(packed(manifest(name="Things"))).message
    assert "digits and dots" in refused(packed(manifest(version="v1"))).message
    assert "under service/" in refused(packed(manifest(service="spec.json"))).message
    under = {**APP, "entry": "index.html"}
    assert "under app/" in refused(packed(manifest(app=under))).message
    wider = {**APP, "default_for": ["pdf"]}
    assert "default_for names only" in refused(packed(manifest(app=wider))).message


def test_a_package_with_a_backend_opens_with_its_commands_and_its_files() -> None:
    files = {**FILES, "backend/compose.yaml": COMPOSE}
    package = opened(packed(manifest(backend=BACKEND), files), LIMIT)
    assert package.manifest.backend is not None
    assert package.manifest.backend.run == "touch started"
    assert package.manifest.backend.stop == "cp started ../../stopped"
    assert package.backend == {"backend/compose.yaml": COMPOSE}


def test_a_backend_names_both_its_commands() -> None:
    assert "backend.stop" in refused(packed(manifest(backend={"run": "touch started"}))).message


def test_a_file_outside_the_two_folders_or_climbing_out_refuses() -> None:
    stray = {**FILES, "README.md": b"hi"}
    assert "README.md is outside" in refused(packed(manifest(), stray)).message
    climbing = {**FILES, "app/../../etc/passwd": b"x"}
    assert "app/../../etc/passwd is outside" in refused(packed(manifest(), climbing)).message


def test_a_named_file_the_zip_lacks_refuses() -> None:
    without_service = {
        path: data for path, data in FILES.items() if not path.startswith("service/")
    }
    assert (
        refused(packed(manifest(), without_service)).message
        == "the package has no service/service.json"
    )
    without_entry = {path: data for path, data in FILES.items() if path != "app/index.html"}
    assert refused(packed(manifest(), without_entry)).message == "the package has no app/index.html"


def test_an_icon_is_a_file_under_app_that_the_zip_carries() -> None:
    outside = {**APP, "icon": "icon.svg"}
    assert "icon is a file under app/" in refused(packed(manifest(app=outside))).message
    missing = {**APP, "icon": "app/icon.svg"}
    assert refused(packed(manifest(app=missing))).message == "the package has no app/icon.svg"


def test_an_app_may_say_how_it_works_and_name_a_desktop_address_with_no_file() -> None:
    told = {**APP, "description": "Click a cell.", "opens": [], "default_for": []}
    package = opened(packed(manifest(app=told)), LIMIT)
    assert package.manifest.app is not None
    assert package.manifest.app.description == "Click a cell."
    routed = {"entry": "/chess"}
    assert opened(packed(manifest(service=None, app=routed), {}), LIMIT).app == {}
    assert "or a desktop address" in refused(packed(manifest(app={"entry": "chess"}))).message


def test_a_service_file_keeps_the_described_shape() -> None:
    bad = {**SERVICE, "documents": []}
    files = {**FILES, "service/service.json": json.dumps(bad).encode()}
    found = refused(packed(manifest(), files))
    assert found.refusal == Refusal.PAYLOAD_INVALID
    assert found.message.startswith("service/service.json: documents")
    unplugged = {**SERVICE, "config": {"tool": "soap", "url": "https://x.test"}}
    files = {**FILES, "service/service.json": json.dumps(unplugged).encode()}
    assert "config" in refused(packed(manifest(), files)).message
