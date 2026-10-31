"""A fixed key the vendor issued, sent in a header or a query parameter."""

from datetime import datetime
from typing import Literal

from pydantic import SecretStr

from vasishta.world.security.api.calling import Attachment, Calling, Request


class Key(Calling):
    type: Literal["key"] = "key"
    place: Literal["header", "query"]
    name: str
    prefix: str | None = None

    def attach(self, secret: SecretStr, request: Request, now: datetime) -> Attachment:
        value = secret.get_secret_value()
        if self.place == "query":
            return Attachment(query={self.name: value})
        return Attachment(headers={self.name: f"{self.prefix} {value}" if self.prefix else value})
