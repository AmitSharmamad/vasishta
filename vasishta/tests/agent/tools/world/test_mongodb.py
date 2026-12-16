"""The MongoDB tool on a real server: what goes in, what comes back exactly, what refuses."""

import json
from pathlib import Path
from uuid import UUID

import psycopg
import pytest
from bson import Binary, Int64
from psycopg.rows import DictRow
from pydantic import JsonValue, SecretStr
from pymongo.asynchronous.database import AsyncDatabase

from tests.conftest import someone
from tests.world.databases.mongodb.server import PASSWORD, Kept, database, port, string
from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.world.mongodb import TRAITS, mongodb
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mongodb.call import MongodbCall
from vasishta.world.databases.mongodb.result import MongodbResponse
from vasishta.world.databases.mongodb.spec import describe
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.publish import published
from vasishta.world.services.service import Service

__all__ = ["database", "port"]

Connection = psycopg.AsyncConnection[DictRow]
Database = AsyncDatabase[Kept]
SPEC = json.dumps({"hosts": ["127.0.0.1"], "version": "7"})
#: One value of each type, as relaxed Extended JSON writes it.
VALUES: dict[str, JsonValue] = {
    "_id": {"$oid": "6b18740abb1d0e182249d4fe"},
    "long": 9007199254740993,
    "double": 1.5,
    "whole": 2.0,
    "nan": {"$numberDouble": "NaN"},
    "infinity": {"$numberDouble": "-Infinity"},
    "decimal": {"$numberDecimal": "0.1000000000000000000000000000000001"},
    "date": {"$date": "2026-01-31T10:00:00.123Z"},
    "early": {"$date": {"$numberLong": "-62135596800001"}},
    "late": {"$date": {"$numberLong": "253402300800000"}},
    "bytes": {"$binary": {"base64": "AAEC", "subType": "00"}},
    "uuid": {"$binary": {"base64": "c//SZESzTGmQ6OfR38A11A==", "subType": "04"}},
    "pattern": {"$regularExpression": {"pattern": "^a", "options": "i"}},
    "stamp": {"$timestamp": {"t": 4, "i": 2}},
    "least": {"$minKey": 1},
    "code": {"$code": "return 1"},
    "nothing": None,
    "nested": {"z": [True, {"a": "é"}], "a": {}},
}


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(Embedder().app, encryption, files=folder)


async def holding(host: Host, connection: Connection, value: str) -> UUID:
    """A user who holds this connection string for the service."""
    service = await Service.get(connection, "notes")
    auth = await Auth.for_service(connection, service.id, "api")
    user = await someone(connection)
    secret = Secret(value=SecretStr(value))
    await Credential.store(connection, host.encryption, auth.id, user, secret)
    return user


@pytest.fixture
async def user(host: Host, connection: Connection, port: int, database: Database) -> UUID:
    await published(host, connection, "notes", describe(SPEC), SPEC)
    return await holding(host, connection, string(port, database.name))


def call(command: dict[str, JsonValue], database: str | None = None) -> MongodbCall:
    return MongodbCall(service="notes", command=command, database=database)


async def failed(host: Host, connection: Connection, user: UUID, asked: MongodbCall) -> Refused:
    with pytest.raises(Refused) as refused:
        await mongodb(host, connection, user, asked)
    assert PASSWORD not in refused.value.message
    return refused.value


def kept(host: Host, response: MongodbResponse) -> object:
    assert response.file is not None
    assert response.file.content_type == "application/json"
    return json.loads((host.config.files / Path(response.file.path).name).read_bytes())


async def test_every_type_goes_in_and_comes_back_the_same(
    host: Host, connection: Connection, user: UUID, database: Database
) -> None:
    written = await mongodb(
        host, connection, user, call({"insert": "values", "documents": [VALUES]})
    )
    assert (written.body, written.documents, written.error) == ({"n": 1, "ok": 1.0}, None, None)
    response = await mongodb(
        host, connection, user, call({"find": "values", "filter": {"_id": VALUES["_id"]}})
    )
    assert (response.documents, response.body, response.ended) == ([VALUES], None, "closed")
    assert json.dumps(response.documents) == json.dumps([VALUES])
    assert json.loads(response.model_dump_json())["documents"] == [VALUES]
    found = await database["values"].find_one({}, {"long": 1})
    assert found is not None
    assert isinstance(found["long"], Int64)
    distinct = await mongodb(host, connection, user, call({"distinct": "values", "key": "late"}))
    assert distinct.body == {"values": [VALUES["late"]], "ok": 1.0}


async def test_a_command_runs_in_the_strings_database_or_the_one_the_call_names(
    host: Host, connection: Connection, user: UUID, database: Database
) -> None:
    listed = await mongodb(host, connection, user, call({"listCollections": 1, "nameOnly": True}))
    assert listed.documents == [{"name": "tasks", "type": "collection"}]
    servers: dict[str, JsonValue] = {"listDatabases": 1, "nameOnly": True}
    everywhere = await mongodb(host, connection, user, call(servers, "admin"))
    assert database.name in json.dumps(everywhere.body)
    wrong = await mongodb(host, connection, user, call(servers))
    assert wrong.error is not None
    assert wrong.error.name == "Unauthorized"
    bad = await failed(host, connection, user, call({"ping": 1}, "a b"))
    assert bad.refusal is Refusal.MALFORMED_CALL


async def test_the_schemas_own_commands_read_the_collections(
    host: Host, connection: Connection, user: UUID
) -> None:
    commands = json.loads(describe(SPEC).documents[0].content)["api"]["commands"]
    collections, indexes, sample = [
        await mongodb(
            host,
            connection,
            user,
            call(json.loads(json.dumps(one).replace("<collection>", "tasks"))),
        )
        for one in commands
    ]
    assert [one["name"] for one in collections.documents or [] if isinstance(one, dict)] == [
        "tasks"
    ]
    assert indexes.documents == [{"v": 2, "key": {"_id": 1}, "name": "_id_"}]
    assert len(sample.documents or []) == 3


async def test_the_databases_own_errors_are_answers(
    host: Host, connection: Connection, user: UUID
) -> None:
    unknown = await mongodb(host, connection, user, call({"nothing": 1}))
    assert unknown.error is not None
    assert (unknown.error.code, unknown.error.name) == (59, "CommandNotFound")
    assert unknown.error.message == "no such command: 'nothing'"
    uncursored = await mongodb(host, connection, user, call({"aggregate": "tasks", "pipeline": []}))
    assert uncursored.error is not None
    assert "cursor" in uncursored.error.message
    assert uncursored.documents is None
    gone = await mongodb(
        host, connection, user, call({"getMore": {"$numberLong": "5"}, "collection": "tasks"})
    )
    assert gone.error is not None
    assert gone.error.name == "CursorNotFound"


async def test_a_write_that_fails_under_ok_is_an_error_and_the_rest_of_it_stands(
    host: Host, connection: Connection, user: UUID, database: Database
) -> None:
    documents: list[JsonValue] = [{"_id": 1}, {"_id": 8}]
    command: dict[str, JsonValue] = {"insert": "tasks", "documents": documents, "ordered": False}
    response = await mongodb(host, connection, user, call(command))
    assert response.error is not None
    assert response.error.code == 11000
    assert response.body is not None
    assert (response.body["ok"], response.body["n"]) == (1.0, 1)
    assert "writeErrors" in response.body
    assert await database.tasks.count_documents({}) == 4


async def test_a_change_is_made_once_and_a_write_stage_fills_its_collection(
    host: Host, connection: Connection, user: UUID, database: Database
) -> None:
    raised: dict[str, JsonValue] = {"q": {"_id": 1}, "u": {"$inc": {"n": 1}}}
    await mongodb(host, connection, user, call({"update": "tasks", "updates": [raised]}))
    assert await database.tasks.find_one({"_id": 1}, {"_id": 0, "n": 1}) == {"n": 1}
    copied = call({"aggregate": "tasks", "pipeline": [{"$out": "copy"}], "cursor": {}})
    assert (await mongodb(host, connection, user, copied)).documents == []
    assert await database["copy"].count_documents({}) == 3


async def test_long_bytes_and_an_oversized_answer_become_files(
    host: Host, connection: Connection, user: UUID, database: Database
) -> None:
    data = bytes(range(256))
    await database.blobs.insert_one({"_id": 1, "held": [{"raw": Binary(data, 5)}], "raw": data})
    response = await mongodb(host, connection, user, call({"find": "blobs"}))
    (blob,) = response.documents or []
    assert isinstance(blob, dict)
    file = blob["raw"]
    assert isinstance(file, dict)
    assert blob == {"_id": 1, "held": [{"raw": file}], "raw": file}
    assert (host.config.files / Path(str(file["path"])).name).read_bytes() == data
    text = "x" * host.config.response_chars
    await database.long.insert_one({"_id": 1, "text": text})
    for command, answer in (
        (call({"find": "long"}), [{"_id": 1, "text": text}]),
        (call({"distinct": "long", "key": "text"}), {"values": [text], "ok": 1.0}),
    ):
        response = await mongodb(host, connection, user, command)
        assert (response.documents, response.body) == (None, None)
        assert kept(host, response) == answer
        whole = await mongodb(host, connection, user, command, offload=False)
        assert answer in (whole.documents, whole.body)


async def test_a_missing_rejected_or_malformed_string_and_a_host_not_allowed_refuse(
    host: Host, connection: Connection, user: UUID, port: int
) -> None:
    assert (await mongodb(host, connection, user, call({"ping": 1}))).body == {"ok": 1.0}
    nobody = await someone(connection)
    refused = await failed(host, connection, nobody, call({"ping": 1}))
    assert refused.refusal is Refusal.CREDENTIAL_MISSING
    for value, refusal in (
        (string(port, "shop", PASSWORD[1:]), Refusal.CREDENTIAL_REJECTED),
        (string(port, "shop").replace("mongodb", "http"), Refusal.CREDENTIAL_REJECTED),
        (string(port, "shop", host="evil.example.test"), Refusal.HOST_NOT_ALLOWED),
    ):
        other = await holding(host, connection, value)
        assert (await failed(host, connection, other, call({"ping": 1}))).refusal is refusal


@pytest.mark.usefixtures("service_id")
async def test_a_service_of_another_tool_is_not_called(host: Host, connection: Connection) -> None:
    asked = MongodbCall(service="shop", command={"ping": 1})
    refused = await failed(host, connection, USER, asked)
    assert refused.message == "shop is not a MongoDB database"


def test_every_call_counts_as_a_change() -> None:
    assert not TRAITS.reads(MongodbCall(service="any", command={"ping": 1}))
