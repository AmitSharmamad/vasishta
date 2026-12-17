"""The GraphQL pipeline against a local vendor: what goes out, what comes back, what refuses."""

import json
from pathlib import Path
from uuid import UUID

import pytest
from pydantic import JsonValue, SecretStr

from tests.conftest import Connection, someone
from tests.world.fakes import USER, host_for
from tests.world.protocols.graphql.notes import (
    KEY,
    OPERATIONS,
    PUBLIC,
    Vendor,
    operation,
    service_file,
)
from vasishta.agent.tools.world.graphql import graphql
from vasishta.agent.tools.world.grpc import grpc
from vasishta.agent.tools.world.install import install
from vasishta.agent.tools.world.update import update
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.graphql.call import GraphqlCall
from vasishta.world.protocols.grpc.call import GrpcCall
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.install import InstallCall, Spec
from vasishta.world.services.service import Service
from vasishta.world.services.update import UpdateCall

JSON = b"application/json"
SPECS = [Spec(name="notes", file="/files/spec.json")]
READ = "query($name: String!) { note(name: $name) { name color owner { name } } }"
KEEP = "mutation($note: NoteInput!) { keep(note: $note) { name color } }"


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


@pytest.fixture
def host(vendor: Vendor, encryption: Encryption, folder: Path) -> Host:
    return host_for(vendor.app, encryption, files=folder)


async def installed(host: Host, connection: Connection, auth: dict[str, JsonValue]) -> None:
    (host.config.files / "spec.json").write_text(service_file(auth))
    (outcome,) = await install(host, connection, USER, InstallCall(specs=SPECS, tool="graphql"))
    assert outcome.installed is not None, outcome


async def holding(host: Host, connection: Connection, auth: dict[str, JsonValue]) -> UUID:
    """The service installed on this sign-in, and a user who holds a secret for it."""
    await installed(host, connection, auth)
    service = await Service.get(connection, "notes")
    held = await Auth.for_service(connection, service.id, "api")
    user = await someone(connection)
    secret = Secret(value=SecretStr("ghp_abc"))
    await Credential.store(connection, host.encryption, held.id, user, secret)
    return user


@pytest.fixture
async def user(host: Host, connection: Connection) -> UUID:
    return await holding(host, connection, KEY)


def call(query: str = READ, **parts: object) -> GraphqlCall:
    given = {"service": "notes", "query": query, "variables": {"name": "a"}, **parts}
    return GraphqlCall.model_validate(given)


async def test_a_query_and_a_mutation_go_out_with_the_key_and_come_back_as_data(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    read = await graphql(host, connection, user, call())
    assert (read.status, read.errors, read.body) == (200, [], None)
    assert read.data == {"note": {"name": "a", "color": "RED", "owner": {"name": "ann"}}}
    note = {"name": "b", "color": "NONE", "kids": [{"name": "c"}]}
    kept = await graphql(host, connection, user, call(KEEP, variables={"note": note}))
    assert kept.data == {"keep": {"name": "b", "color": "NONE"}}
    (headers, body), (_, second) = vendor.seen
    assert headers["authorization"] == "token ghp_abc"
    assert headers["content-type"] == "application/json"
    assert body == {"query": READ, "variables": {"name": "a"}}
    assert second["variables"] == {"note": note}


async def test_a_public_service_sends_no_key_and_only_allowed_headers(
    host: Host, connection: Connection, vendor: Vendor
) -> None:
    await installed(host, connection, PUBLIC)
    await graphql(host, connection, USER, call(headers={"X-Other": "no", "Authorization": "no"}))
    ((headers, _),) = vendor.seen
    assert not {"authorization", "x-other"} & set(headers)


async def test_errors_under_200_are_a_failure_and_beside_data_are_not(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    missing = await graphql(host, connection, user, call(variables={"name": "nobody"}))
    assert (missing.status, missing.failed, missing.data) == (200, True, {"note": None})
    assert "no such note" in str(missing.errors)
    wrong = await graphql(host, connection, user, call("{ nope }"))
    assert (wrong.failed, wrong.data) == (True, None)
    assert "Cannot query field 'nope'" in str(wrong.errors)
    grouped = {"data": {"notes": {"one": None}}, "errors": [{"message": "no such note"}]}
    vendor.answer = (200, JSON, json.dumps(grouped).encode())
    assert (await graphql(host, connection, user, call())).failed
    partial = {"data": {"a": []}, "errors": [{"message": "c"}], "extensions": {"cost": 3}}
    vendor.answer = (200, JSON, json.dumps(partial).encode())
    some = await graphql(host, connection, user, call())
    assert (some.failed, some.data, some.errors) == (False, partial["data"], partial["errors"])
    assert some.body == {"extensions": {"cost": 3}}


async def test_an_answer_that_is_not_graphqls_comes_back_as_it_came(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    for status, kind, raw, body in (
        (502, b"text/html", b"<p>down</p>", "<p>down</p>"),
        (403, JSON, b'{"message": "slow down"}', {"message": "slow down"}),
        (200, JSON, b'{"data": null, "errors": "odd"}', {"errors": "odd"}),
    ):
        vendor.answer = (status, kind, raw)
        came = await graphql(host, connection, user, call())
        assert (came.status, came.data, came.errors, came.body) == (status, None, [], body)
        assert came.failed is (status != 200)


async def test_a_long_answer_is_a_file_with_the_first_errors_beside_it(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    data = {"rows": ["x" * 100] * 500}
    errors = [{"message": str(n)} for n in range(50)]
    long = {"data": data, "errors": errors}
    vendor.answer = (200, JSON, json.dumps(long).encode())
    came = await graphql(host, connection, user, call())
    assert (came.data, came.errors) == (None, errors[:10])
    assert came.file is not None
    assert json.loads((host.config.files / Path(came.file.path).name).read_text()) == long
    whole = await graphql(host, connection, user, call(), offload=False)
    assert (whole.data, whole.errors, whole.file) == (data, errors, None)


async def test_a_rejected_key_refuses_by_status_or_by_apollos_code_and_is_never_shown(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    said = [{"message": "who?", "extensions": {"code": "UNAUTHENTICATED"}}]
    for status, answer in (
        (401, {}),
        (200, {"errors": said}),
        (200, {"data": None, "errors": said}),
    ):
        vendor.answer = (status, JSON, json.dumps(answer).encode())
        with pytest.raises(Refused) as refused:
            await graphql(host, connection, user, call())
        assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED
    echoed = {"data": {"me": "ghp_abc"}, "errors": [{"message": "token ghp_abc is old"}]}
    vendor.answer = (200, JSON, json.dumps(echoed).encode())
    assert "ghp_abc" not in (await graphql(host, connection, user, call())).model_dump_json()


async def test_no_key_refuses_before_anything_is_sent_and_so_does_the_wrong_tool(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    with pytest.raises(Refused) as refused:
        await graphql(host, connection, await someone(connection), call())
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING
    with pytest.raises(Refused, match="not called over gRPC"):
        await grpc(host, connection, user, GrpcCall(service="notes", method="a/b"))
    assert vendor.seen == []


async def test_a_host_the_sign_in_does_not_name_is_never_sent_the_key(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    service = await Service.get(connection, "notes")
    held = await Auth.for_service(connection, service.id, "api")
    moved = held.calling().model_copy(update={"allowed_hosts": ["other.example.test"]})
    await Auth.write(connection, service.id, "api", moved)
    with pytest.raises(Refused) as refused:
        await graphql(host, connection, user, call())
    assert refused.value.refusal is Refusal.HOST_NOT_ALLOWED
    assert vendor.seen == []


async def test_an_update_changes_the_documents_and_keeps_the_sign_in(
    host: Host, connection: Connection, user: UUID
) -> None:
    changed = service_file(documents=[OPERATIONS[0], operation("query find", hitl=False)])
    (host.config.files / "spec.json").write_text(changed)
    (outcome,) = await update(host, connection, USER, UpdateCall(specs=SPECS, tool="graphql"))
    assert outcome.updated is not None
    assert (outcome.updated.added, outcome.updated.changed, outcome.updated.dropped) == (1, 0, 1)
    assert (await graphql(host, connection, user, call())).status == 200
