"""Install writes the service, its auth, its documents and vectors; a dry run writes nothing."""

import json
from collections.abc import Mapping, Sequence
from pathlib import Path

import psycopg
import pytest
from psycopg.rows import DictRow

from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.world.install import install
from vasishta.agent.tools.world.uninstall import uninstall
from vasishta.host import Host
from vasishta.world.core import described
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.auth import Auth
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.document import Document
from vasishta.world.services.install import InstallCall, Spec, review
from vasishta.world.services.publish import Installed
from vasishta.world.services.service import Service
from vasishta.world.services.uninstall import UninstallCall

Connection = psycopg.AsyncConnection[DictRow]
SPEC = "/files/spec.json"


def call(name: str, file: str = SPEC, *, dry_run: bool = False) -> InstallCall:
    return InstallCall(specs=[Spec(name=name, file=file)], tool="rest", dry_run=dry_run)


async def one(host: Host, connection: Connection, asked: InstallCall) -> Installed:
    """A batch of one, its service installed; the test fails on a refusal."""
    (outcome,) = await install(host, connection, USER, asked)
    assert outcome.installed is not None, outcome
    return outcome.installed


MANIFESTS = Path(__file__).parents[3] / "src" / "vasishta" / "world" / "security" / "manifests.json"


HOSTS = ["api.example.test"]
BEARER = {
    "type": "key",
    "allowed_hosts": HOSTS,
    "place": "header",
    "name": "Authorization",
    "prefix": "Bearer",
}
OAUTH = {
    "type": "oauth",
    "allowed_hosts": HOSTS,
    "grant": "authorization_code",
    "authorize_url": "https://id.example.test/authorize",
    "token_url": "https://id.example.test/token",
    "scopes": ["read", "write"],
}
PUBLIC = {"type": "public", "allowed_hosts": HOSTS}


def operation(key: str, summary: str = "") -> dict[str, object]:
    """One document of a service file, for a call that asks the user first."""
    method, _, path = key.partition(" ")
    api = {"method": method, "path": path}
    content = json.dumps({"summary": summary, "description": "", "api": api})
    return {"key": key, "searchable": f"{key} {summary}", "content": content, "hitl": True}


THINGS = [
    operation("GET /things", "List things"),
    operation("POST /things", "Make a thing"),
    operation("DELETE /things/{id}"),
]


#: A document that does not say whether a call on it asks the user.
UNSAID = {"key": "GET /things", "searchable": "List things", "content": "{}"}


def spec(
    auth: Mapping[str, object],
    documents: Sequence[Mapping[str, object]] = THINGS,
    url: str = "https://api.example.test/v1",
) -> bytes:
    config = {"tool": "rest", "url": url, "version": "7"}
    made = {"config": config, "auth": dict(auth), "documents": list(documents)}
    return json.dumps(made).encode()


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


async def test_install_writes_everything_the_spec_declares(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    done = await one(host, connection, call("example", SPEC))
    assert done.written
    assert done.documents == 3
    service = await Service.get(connection, "example")
    assert service.config.tool == "rest"
    assert str(service.config.url) == "https://api.example.test/v1"
    assert service.spec == spec(BEARER).decode()
    auth = await Auth.for_service(connection, service.id, "api")
    assert auth.type == "key"
    assert auth.config.model_dump()["prefix"] == "Bearer"
    documents = await Document.for_service(connection, service.id)
    assert [d.key for d in documents] == ["DELETE /things/{id}", "GET /things", "POST /things"]
    assert sorted(embedder.seen[0]) == sorted(d.searchable for d in documents)
    cursor = await connection.execute("SELECT count(*) AS n FROM world.embeddings")
    row = await cursor.fetchone()
    assert row is not None
    assert row["n"] == 3


async def test_a_flipped_flag_is_a_change_and_the_document_loses_its_vector(
    host: Host, connection: Connection
) -> None:
    await one(host, connection, call("example", SPEC))
    service = await Service.get(connection, "example")
    before = await Document.for_service(connection, service.id)
    assert all(d.hitl for d in before)
    documents = [
        described.Document(
            key=d.key, searchable=d.searchable, content=d.content, hitl=d.key != "GET /things"
        )
        for d in before
    ]
    changed = await Document.replace(connection, service.id, documents)
    assert [(d.key, d.hitl) for d in changed] == [("GET /things", False)]
    cursor = await connection.execute("SELECT count(*) AS n FROM world.embeddings")
    row = await cursor.fetchone()
    assert row is not None
    assert row["n"] == 2  # the flipped document lost its vector; the other two kept theirs


async def test_a_dry_run_reports_and_writes_nothing(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    facts = await one(host, connection, call("example", dry_run=True))
    assert not facts.written
    assert (facts.documents, facts.auth) == (3, "key")
    assert embedder.seen == []
    with pytest.raises(Refused):
        await Service.get(connection, "example")


async def test_the_review_says_what_the_user_approves(host: Host) -> None:
    text = review(host, call("example"))
    assert "Install service 'example'" in text
    assert "Reaches api.example.test and no other host" in text
    assert "3 documents" in text


async def test_oauth_and_public_specs_get_their_auth(
    host: Host, connection: Connection, files: Path
) -> None:
    (files / "oauth.json").write_bytes(spec(OAUTH))
    (files / "open.json").write_bytes(spec(PUBLIC))
    await one(host, connection, call("withoauth", "/files/oauth.json"))
    await one(host, connection, call("open", "/files/open.json"))
    oauth = await Auth.for_service(
        connection, (await Service.get(connection, "withoauth")).id, "api"
    )
    assert oauth.config.model_dump()["grant"] == "authorization_code"
    assert oauth.config.model_dump()["scopes"] == ["read", "write"]
    public = await Auth.for_service(connection, (await Service.get(connection, "open")).id, "api")
    assert public.type == "public"


async def test_a_known_vendor_gets_its_rows(
    host: Host, connection: Connection, files: Path
) -> None:
    known = next(
        name for name, rows in json.loads(MANIFESTS.read_text()).items() if "webhook" in rows
    )
    (files / "known.json").write_bytes(spec(BEARER))
    await one(host, connection, call(known, "/files/known.json"))
    service = await Service.get(connection, known)
    webhook = await Auth.for_service(connection, service.id, "webhook")
    assert webhook.kind == "webhook"


async def test_installing_again_replaces_and_uninstall_cascades(
    host: Host, connection: Connection, files: Path, embedder: Embedder
) -> None:
    await one(host, connection, call("example", SPEC))
    (files / "spec.json").write_bytes(spec(BEARER, [operation("GET /only", "Only")]))
    again = await one(host, connection, call("example", SPEC))
    assert again.documents == 1
    assert [len(seen) for seen in embedder.seen] == [3, 1]
    service = await Service.get(connection, "example")
    assert [d.key for d in await Document.for_service(connection, service.id)] == ["GET /only"]
    (gone,) = await uninstall(host, connection, USER, UninstallCall(names=["example"]))
    assert gone.removed
    cursor = await connection.execute("SELECT count(*) AS n FROM world.documents")
    row = await cursor.fetchone()
    assert row is not None
    assert row["n"] == 0
    (twice,) = await uninstall(host, connection, USER, UninstallCall(names=["example"]))
    assert (twice.removed, twice.refusal) == (False, Refusal.UNKNOWN_SERVICE)


async def test_an_unchanged_spec_embeds_nothing_again(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    await one(host, connection, call("example"))
    await one(host, connection, call("example"))
    assert [len(seen) for seen in embedder.seen] == [3]
    service = await Service.get(connection, "example")
    assert len(await Document.for_service(connection, service.id)) == 3


async def test_a_changed_body_is_embedded_again(
    host: Host, connection: Connection, files: Path, embedder: Embedder
) -> None:
    await one(host, connection, call("example"))
    reworded = [operation("GET /things", "List all things"), *THINGS[1:]]
    (files / "spec.json").write_bytes(spec(BEARER, reworded))
    await one(host, connection, call("example"))
    assert [len(seen) for seen in embedder.seen] == [3, 1]
    assert "List all things" in embedder.seen[1][0]


@pytest.mark.parametrize(
    ("given", "said"),
    [
        (spec(PUBLIC, [UNSAID]), "do not say their hitl: GET /things"),
        (b'{"openapi": "3.1.0", "paths": {}}', "documents: Field required"),
        (b"openapi: 3.1.0", "is not JSON"),
    ],
)
async def test_what_is_not_a_service_file_is_refused_with_the_reason(
    host: Host, connection: Connection, files: Path, given: bytes, said: str
) -> None:
    (files / "bad.json").write_bytes(given)
    (outcome,) = await install(host, connection, USER, call("bad", "/files/bad.json"))
    assert (outcome.installed, outcome.refusal) == (None, Refusal.PAYLOAD_INVALID)
    assert outcome.message is not None
    assert said in outcome.message


async def test_a_bad_spec_in_a_batch_takes_only_itself_down(
    host: Host, connection: Connection, files: Path
) -> None:
    (files / "bad.json").write_bytes(spec(PUBLIC, [UNSAID]))
    (files / "other.json").write_bytes(spec(BEARER))
    batch = InstallCall(
        specs=[
            Spec(name="first", file=SPEC),
            Spec(name="bad", file="/files/bad.json"),
            Spec(name="last", file="/files/other.json"),
        ],
        tool="rest",
    )
    outcomes = await install(host, connection, USER, batch)
    assert [(o.name, o.installed is not None, o.refusal) for o in outcomes] == [
        ("first", True, None),
        ("bad", False, Refusal.PAYLOAD_INVALID),
        ("last", True, None),
    ]
    assert [s.name for s in await Service.installed(connection)] == ["first", "last"]
