"""Update replaces an installed service's documents and leaves its auth and credentials alone."""

from pathlib import Path

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic import SecretStr

from tests.conftest import someone
from tests.world.fakes import USER, Embedder, host_for
from tests.world.services.test_edges import broken
from tests.world.services.test_install import BEARER, OAUTH, SPEC, one, spec
from tests.world.services.test_install import call as installing
from vasishta.agent.tools.world.update import update
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.document import Document
from vasishta.world.services.install import Spec
from vasishta.world.services.service import Service
from vasishta.world.services.update import UpdateCall, Updated

Connection = psycopg.AsyncConnection[DictRow]
#: The spec's paths after the vendor changed: one operation reworded, one new, one gone.
LATER = {
    "/things": {"get": {"summary": "List all things"}, "post": {"summary": "Make a thing"}},
    "/others": {"get": {"summary": "List others"}},
}


def call(name: str, file: str = SPEC, *, dry_run: bool = False) -> UpdateCall:
    return UpdateCall(specs=[Spec(name=name, file=file)], tool="rest", dry_run=dry_run)


async def done(host: Host, connection: Connection, asked: UpdateCall) -> Updated:
    """A batch of one, its service updated; the test fails on a refusal."""
    (outcome,) = await update(host, connection, USER, asked)
    assert outcome.updated is not None, outcome
    return outcome.updated


@pytest.fixture
def files(folder: Path) -> Path:
    (folder / "spec.json").write_bytes(spec(BEARER))
    return folder


@pytest.fixture
def embedder() -> Embedder:
    return Embedder()


@pytest.fixture
def host(embedder: Embedder, encryption: Encryption, files: Path) -> Host:
    return host_for(embedder.app, encryption, files=files)


async def test_update_replaces_the_documents_and_embeds_only_what_changed(
    host: Host, connection: Connection, files: Path, embedder: Embedder
) -> None:
    await one(host, connection, installing("example"))
    service = await Service.get(connection, "example")
    before = {d.key: d.id for d in await Document.for_service(connection, service.id)}
    (files / "spec.json").write_bytes(spec(BEARER, paths=LATER))
    counted = await done(host, connection, call("example"))
    assert counted == Updated(added=1, changed=1, dropped=1)
    after = {d.key: d.id for d in await Document.for_service(connection, service.id)}
    assert sorted(after) == ["GET /others", "GET /things", "POST /things"]
    assert (after["GET /things"], after["POST /things"]) == (
        before["GET /things"],
        before["POST /things"],
    )
    assert [len(seen) for seen in embedder.seen] == [3, 2]
    assert await Document.unembedded(connection, service.id, host.config.embedder.model) == []


async def test_update_leaves_the_row_the_auth_and_the_credential_as_they_are(
    host: Host, connection: Connection, files: Path, encryption: Encryption
) -> None:
    await one(host, connection, installing("example"))
    service = await Service.get(connection, "example")
    auth = await Auth.for_service(connection, service.id, "api")
    user = await someone(connection)
    await Credential.store(connection, encryption, auth.id, user, Secret(value=SecretStr("k")))
    (files / "spec.json").write_bytes(
        spec(OAUTH, paths=LATER, servers=[{"url": "https://moved.example.test/v2"}])
    )
    await done(host, connection, call("example"))
    assert await Service.get(connection, "example") == service
    assert await Auth.for_service(connection, service.id, "api") == auth
    assert auth.id in await Credential.for_auths(connection, [auth.id], user)


async def test_update_keeps_the_app_an_oauth_service_was_registered_with(
    host: Host, connection: Connection, files: Path, encryption: Encryption
) -> None:
    (files / "spec.json").write_bytes(spec(OAUTH))
    await one(host, connection, installing("example"))
    service = await Service.get(connection, "example")
    scheme = (await Auth.for_service(connection, service.id, "api")).config
    assert isinstance(scheme, OAuth)
    await Auth.write(
        connection, service.id, "api", scheme.with_app(encryption, "app-1", SecretStr("shh"))
    )
    (files / "spec.json").write_bytes(spec(OAUTH, paths=LATER))
    await done(host, connection, call("example"))
    kept = (await Auth.for_service(connection, service.id, "api")).config
    assert isinstance(kept, OAuth)
    assert kept.client_id == "app-1"


async def test_a_dry_run_counts_and_writes_nothing(
    host: Host, connection: Connection, files: Path, embedder: Embedder
) -> None:
    await one(host, connection, installing("example"))
    (files / "spec.json").write_bytes(spec(BEARER, paths=LATER))
    counted = await done(host, connection, call("example", dry_run=True))
    assert counted == Updated(added=1, changed=1, dropped=1)
    service = await Service.get(connection, "example")
    keys = [d.key for d in await Document.for_service(connection, service.id)]
    assert keys == ["DELETE /things/{id}", "GET /things", "POST /things"]
    assert [len(seen) for seen in embedder.seen] == [3]


async def test_a_name_that_is_not_installed_refuses_and_takes_only_itself_down(
    host: Host, connection: Connection, files: Path
) -> None:
    await one(host, connection, installing("example"))
    (files / "spec.json").write_bytes(spec(BEARER, paths=LATER))
    batch = UpdateCall(
        specs=[Spec(name="nothing", file=SPEC), Spec(name="example", file=SPEC)], tool="rest"
    )
    outcomes = await update(host, connection, USER, batch)
    assert [(o.name, o.updated is not None, o.refusal) for o in outcomes] == [
        ("nothing", False, Refusal.UNKNOWN_SERVICE),
        ("example", True, None),
    ]


async def test_an_embedder_that_fails_leaves_the_service_as_it_was(
    host: Host, connection: Connection, files: Path, encryption: Encryption
) -> None:
    await one(host, connection, installing("example"))
    (files / "spec.json").write_bytes(spec(BEARER, paths=LATER))
    down = host_for(broken, encryption, files=files)
    (outcome,) = await update(down, connection, USER, call("example"))
    assert (outcome.updated, outcome.refusal) == (None, Refusal.UNREACHABLE)
    service = await Service.get(connection, "example")
    keys = [d.key for d in await Document.for_service(connection, service.id)]
    assert keys == ["DELETE /things/{id}", "GET /things", "POST /things"]
