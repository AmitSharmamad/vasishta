"""A database reached by a connection string; the string itself is the credential."""

from datetime import datetime
from typing import Literal

from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.calling import Attachment, Calling, Request


class Connection(Calling):
    type: Literal["connection"] = "connection"

    def attach(self, secret: SecretStr, request: Request, now: datetime) -> Attachment:
        """The string opens a database and goes on no request."""
        raise Refused(Refusal.MALFORMED_CALL, "a connection string does not go on a request")
