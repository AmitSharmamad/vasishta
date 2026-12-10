"""Before anything is sent: the service is Snowflake's, its address allowed, its key a token."""

import json
import math
from dataclasses import dataclass

from pydantic import BaseModel, JsonValue

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.snowflake.call import Scalar, SnowflakeCall
from vasishta.world.databases.snowflake.config import SnowflakeConfig
from vasishta.world.security.api.calling import Request, check_url
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth

#: Where the SQL API takes a statement.
STATEMENTS = "/api/v2/statements"
#: Answer at once with the statement's handle, so that at the deadline it can always be cancelled.
SUBMIT = "?async=true"
#: What the SQL API calls each JSON value's type; none goes as text with no value.
TYPES: dict[type, str] = {bool: "BOOLEAN", int: "FIXED", float: "REAL", str: "TEXT"}
#: The kind of token the key is, which the SQL API asks to be told.
TOKEN = {"X-Snowflake-Authorization-Token-Type": "PROGRAMMATIC_ACCESS_TOKEN"}
JSON = {"Content-Type": "application/json", "Accept": "application/json"}


@dataclass(frozen=True)
class Prepared:
    """The call with its checks behind it: the request, the key that signs it, its timeouts."""

    request: Request
    key: Key
    timeouts: Timeouts


def bound(value: Scalar) -> dict[str, JsonValue]:
    """One value as the SQL API binds it: its type, and its text."""
    if value is None:
        return {"type": "TEXT", "value": None}
    text = json.dumps(value) if isinstance(value, bool) else str(value)
    return {"type": TYPES[type(value)], "value": text}


def check(call: SnowflakeCall, config: BaseModel, auth: Auth) -> Prepared:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, SnowflakeConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a Snowflake database")
    if not isinstance(auth.config, Key):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no access token")
    url = config.url.removesuffix("/") + STATEMENTS + SUBMIT
    check_url(url, auth.config.allowed_hosts)
    # Snowflake stops the statement itself at the deadline, should the cancel be lost.
    body: dict[str, JsonValue] = {
        "statement": call.statement,
        "timeout": math.ceil(config.timeouts.total_s),
    }
    if call.params:
        body["bindings"] = {str(at): bound(one) for at, one in enumerate(call.params, 1)}
    request = Request(method="POST", url=url, headers=JSON | TOKEN, body=json.dumps(body).encode())
    return Prepared(request=request, key=auth.config, timeouts=config.timeouts)
