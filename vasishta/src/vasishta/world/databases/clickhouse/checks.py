"""Before anything is sent: the service is ClickHouse's, and its address allowed."""

from dataclasses import dataclass

from pydantic import BaseModel

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.clickhouse.call import ClickhouseCall, Scalar
from vasishta.world.databases.clickhouse.config import ClickhouseConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.calling import Request, check_url
from vasishta.world.security.auth import Auth

#: How ClickHouse reads NULL in a value's text.
NULL = "\\N"
#: What ClickHouse reads as an escape in a value's text, and how each is written to stand as
#: itself; the backslash first, so that no other's backslash is doubled.
ESCAPES = (("\\", "\\\\"), ("\t", "\\t"), ("\n", "\\n"))


@dataclass(frozen=True)
class Prepared:
    """The call with its checks behind it: the request, its values, how it signs in, how long."""

    request: Request
    values: dict[str, str]
    scheme: Basic
    timeouts: Timeouts


def encoded(text: str) -> bytes:
    try:
        return text.encode()
    except UnicodeEncodeError as error:
        raise Refused(Refusal.MALFORMED_CALL, "a text holds half of a character") from error


def written(value: Scalar) -> str:
    """A value as ClickHouse reads it from text: NULL as its mark, a yes or no as true or false."""
    if value is None:
        return NULL
    if isinstance(value, bool):
        return "true" if value else "false"
    text = str(value)
    for plain, escaped in ESCAPES:
        text = text.replace(plain, escaped)
    return text


def check(call: ClickhouseCall, config: BaseModel, auth: Auth) -> Prepared:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, ClickhouseConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a ClickHouse database")
    if not isinstance(auth.config, Basic):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no user to sign in with")
    check_url(str(config.url), auth.config.allowed_hosts)
    return Prepared(
        request=Request(method="POST", url=str(config.url), body=encoded(call.statement)),
        values={name: written(value) for name, value in call.params.items()},
        scheme=auth.config,
        timeouts=config.timeouts,
    )
