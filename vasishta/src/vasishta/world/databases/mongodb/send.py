"""The wire: one connection, the command sent once, its documents read until they end."""

import asyncio
import math
import time
from collections.abc import Mapping
from dataclasses import dataclass, replace
from functools import partial
from typing import Literal

from bson import encode
from bson.codec_options import CodecOptions, DatetimeConversion
from bson.raw_bson import RawBSONDocument
from pymongo import AsyncMongoClient, timeout
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import (
    ConfigurationError,
    ConnectionFailure,
    DocumentTooLarge,
    InvalidName,
    NotPrimaryError,
    OperationFailure,
    PyMongoError,
)
from pymongo.server_description import ServerDescription

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.mongodb.call import MongodbCall, decoded
from vasishta.world.databases.mongodb.checks import Address, malformed

Ended = Literal["closed", "deadline", "cap", "dropped"]
Client = AsyncMongoClient[RawBSONDocument]
Database = AsyncDatabase[RawBSONDocument]

#: How much longer we wait than the database is told to work: its own word that it stopped comes
#: before ours, which cannot say what became of a change.
GRACE_S = 2
#: The commands answered by a cursor; an aggregate that explains itself is not.
CURSORS = frozenset({"aggregate", "find", "listCollections", "listIndexes"})
#: Each document as its bytes, which are counted, and read only once they are all here.
RAW = CodecOptions(
    document_class=RawBSONDocument,
    unicode_decode_error_handler="replace",
    datetime_conversion=DatetimeConversion.DATETIME_MS,
)
#: Why the rest of an answer did not come.
CUT = {
    "deadline": "no answer within the call's deadline",
    "dropped": "the connection was lost before the answer",
}
#: What is known of a call whose answer never came.
UNSURE = "it may or may not have been carried out, whole or in part"


@dataclass(frozen=True)
class Sent:
    """What came, as BSON: the reply, or for a cursor its documents, or both when it failed."""

    reply: bytes | None = None
    documents: list[bytes] | None = None
    ended: Ended = "closed"
    elapsed_ms: int = 0


def named(hosts: frozenset[str], servers: list[ServerDescription]) -> list[ServerDescription]:
    """The servers the string names; a replica set may tell the driver of others."""
    return [one for one in servers if one.address[0] in hosts]


def opened(address: Address, timeouts: Timeouts) -> Client:
    """A client of this call's own, which connects at its first command and repeats none."""
    connect_ms = math.ceil(timeouts.connect_s * 1000)
    try:
        return AsyncMongoClient(
            address.string.get_secret_value(),
            document_class=RawBSONDocument,
            directConnection=address.direct,
            server_selector=address.hosts and partial(named, address.hosts),
            # Both names of the one option, or the string's own under the other would conflict.
            tls=address.encrypted,
            ssl=address.encrypted,
            serverSelectionTimeoutMS=connect_ms,
            connectTimeoutMS=connect_ms,
            retryReads=False,
            retryWrites=False,
        )
    except (PyMongoError, ValueError, TypeError):
        raise malformed() from None


def inside(client: Client, name: str) -> Database:
    try:
        return client.get_database(name, codec_options=RAW)
    except InvalidName as error:
        raise Refused(Refusal.MALFORMED_CALL, str(error)) from error


async def connect(client: Client, connect_s: float) -> None:
    """Reach the server and sign in, apart from the command, so that a failure here is no change."""
    try:
        async with asyncio.timeout(connect_s):
            await client.admin.command("ping", read_preference=client.read_preference)
    except OperationFailure as error:
        message = "the database refused the sign-in: check the user, password and authSource"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message) from error
    except (TimeoutError, ConnectionFailure, ConfigurationError) as error:
        message = (
            f"no connection within {connect_s:g} s to a host the string names; off this machine "
            "it must be encrypted"
        )
        raise Refused(Refusal.UNREACHABLE, message) from error


def failed(error: OperationFailure | NotPrimaryError, documents: list[bytes] | None) -> Sent:
    """The database's own refusal is its answer, beside what it had already given."""
    assert isinstance(error.details, Mapping)
    return Sent(reply=encode(error.details), documents=documents or None)


def cut(documents: list[bytes], ended: Ended) -> Sent:
    """The documents that came before the answer was cut off; with none, only why is known."""
    if not documents:
        raise Refused(Refusal.UNREACHABLE, f"{CUT[ended]}; {UNSURE}")
    return Sent(documents=documents, ended=ended)


async def collect(
    database: Database, command: dict[str, object], cap: int, documents: list[bytes]
) -> Sent:
    """The documents, added as they arrive until they end or the cap; then the cursor is closed."""
    got = 0
    try:
        found = await database.cursor_command(
            command, read_preference=database.read_preference, codec_options=RAW
        )
        async with found as cursor:
            async for one in cursor:
                if got >= cap:
                    return Sent(documents=documents, ended="cap")
                documents.append(bytes(one.raw))
                got += len(one.raw)
    except (OperationFailure, NotPrimaryError) as error:
        return failed(error, documents)
    return Sent(documents=documents)


async def asked(
    database: Database, command: dict[str, object], cap: int, documents: list[bytes]
) -> Sent:
    """The command as it is, its answer a cursor's documents or the one reply."""
    if next(iter(command)) in CURSORS and not command.get("explain"):
        return await collect(database, command, cap, documents)
    try:
        reply = await database.command(command, codec_options=RAW)
    except (OperationFailure, NotPrimaryError) as error:
        return failed(error, None)
    return Sent(reply=bytes(reply.raw))


async def send(address: Address, call: MongodbCall, timeouts: Timeouts, cap: int) -> Sent:
    """The command goes once, to stop by itself at the deadline unless it says when."""
    started = time.perf_counter()
    command = decoded(call.command)
    command.setdefault("maxTimeMS", math.ceil(timeouts.total_s * 1000))
    client = opened(address, timeouts)
    documents: list[bytes] = []
    try:
        database = inside(client, address.database)
        await connect(client, timeouts.connect_s)
        async with asyncio.timeout(timeouts.total_s + GRACE_S):
            sent = await asked(database, command, cap, documents)
    except TimeoutError:
        sent = cut(documents, "deadline")
    except DocumentTooLarge as error:
        raise Refused(Refusal.MALFORMED_CALL, str(error)) from error
    except ConnectionFailure:
        sent = cut(documents, "dropped")
    finally:
        # The driver says goodbye before it closes, and would wait long on a server gone silent.
        with timeout(timeouts.connect_s):
            await client.close()
    return replace(sent, elapsed_ms=round((time.perf_counter() - started) * 1000))
