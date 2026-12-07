"""HTTP Basic on every call: a harbour office's user name and password."""

import hmac
import os

from flask import Response, request


def users() -> dict[str, str]:
    """The offices that may call, from TIDEWATCH_USERS as name:password pairs, comma separated."""
    pairs = [pair.split(":", 1) for pair in os.environ.get("TIDEWATCH_USERS", "").split(",") if pair]
    return {name: password for name, password in pairs}


def signed_in() -> Response | None:
    """Let the call through when its Basic user name and password are an office's."""
    given = request.authorization
    known = users().get(given.username or "") if given and given.type == "basic" else None
    if known is not None and hmac.compare_digest(known, given.password or ""):
        return None
    challenge = {"WWW-Authenticate": 'Basic realm="tidewatch"'}
    return Response("sign in with your office's user name and password", 401, challenge)
