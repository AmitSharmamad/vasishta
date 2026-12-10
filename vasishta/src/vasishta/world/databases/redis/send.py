"""The wire: one connection, the command sent once, its reply read whole by the driver."""

import asyncio
import time
from dataclasses import dataclass, replace
from typing import Literal

from pydantic import BaseModel
from redis.asyncio.connection import Connection as Wire
from redis.asyncio.connection import SSLConnection
from redis.exceptions import AuthenticationError, InvalidResponse, RedisError, ResponseError
from redis.exceptions import ConnectionError as Lost

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.redis.call import RedisCall
from vasishta.world.databases.redis.checks import Address

Ended = Literal["closed", "deadline", "dropped"]


class Failure(BaseModel):
    """What Redis said went wrong, as the driver gives it: the first word, and its words."""

    model_config = {"frozen": True}

    #: As WRONGTYPE, ERR or NOPERM; none where the driver found no such word.
    kind: str | None = None
    message: str


@dataclass(frozen=True)
class Sent:
    #: The reply as the driver read it: bytes, numbers, lists and maps; none for a null.
    reply: object = None
    error: Failure | None = None
    ended: Ended = "closed"
    elapsed_ms: int = 0


def opened(address: Address, timeouts: Timeouts) -> Wire:
    """A connection of this call's own; it retries nothing."""
    kind = SSLConnection if address.encrypted else Wire
    return kind(
        host=address.host,
        port=address.port,
        username=address.username,
        password=None if address.password is None else address.password.get_secret_value(),
        db=address.database,
        protocol=3,
        socket_connect_timeout=timeouts.connect_s,
        # The call's own deadline ends a read; a socket timeout would end a blocking command first.
        socket_timeout=None,
    )


def failure(error: RedisError) -> Failure:
    return Failure(kind=error.status_code, message=str(error))


async def connect(wire: Wire, address: Address, command: list[str], connect_s: float) -> None:
    """Reach the server, sign in, choose the database, then send the command; it retries nothing.

    The driver's errors are dropped where they could repeat the user.
    """
    try:
        async with asyncio.timeout(connect_s):
            await wire.send_command(*command)
    except AuthenticationError:
        message = "Redis refused the sign-in: check the user and password"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message) from None
    except ResponseError as error:
        message = f"Redis refused the connection: {error}"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message) from None
    except (TimeoutError, RedisError, OSError):
        message = (
            f"no connection within {connect_s:g} s to {address.host}:{address.port}; off this "
            "machine it must be encrypted"
        )
        raise Refused(Refusal.UNREACHABLE, message) from None


async def asked(wire: Wire) -> Sent:
    """The reply, a push among them; Redis's refusal of the command is its answer.

    A lost connection is no answer, and a reply the driver cannot read is refused.
    """
    try:
        reply: object = await wire.read_response(push_request=True)
    except (ResponseError, Lost) as error:
        if isinstance(error, Lost) and error.status_code is None:
            raise
        return Sent(error=failure(error))
    except (InvalidResponse, TypeError):
        message = "Redis sent a reply that cannot be read; the command may have been carried out"
        raise Refused(Refusal.UNREACHABLE, message) from None
    return Sent(reply=reply)


async def send(address: Address, call: RedisCall, timeouts: Timeouts) -> Sent:
    """The command goes once; at the deadline its reply is no longer waited for.

    Neither then nor when the connection is lost is it known whether the command was carried out.
    """
    started = time.perf_counter()
    wire = opened(address, timeouts)
    try:
        await connect(wire, address, call.command, timeouts.connect_s)
        async with asyncio.timeout(timeouts.total_s):
            sent = await asked(wire)
    except TimeoutError:
        sent = Sent(ended="deadline")
    except (Lost, OSError):
        sent = Sent(ended="dropped")
    finally:
        await wire.disconnect()
    return replace(sent, elapsed_ms=round((time.perf_counter() - started) * 1000))
