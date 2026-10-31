"""HTTP basic: a username and password on every call, as `user:password`."""

import base64
from datetime import datetime
from typing import Literal

from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.calling import Attachment, Calling, Request


class Basic(Calling):
    type: Literal["basic"] = "basic"

    def attach(self, secret: SecretStr, request: Request, now: datetime) -> Attachment:
        value = secret.get_secret_value()
        if ":" not in value:
            raise Refused(Refusal.CREDENTIAL_MISSING, "a basic credential is user:password")
        encoded = base64.b64encode(value.encode()).decode()
        return Attachment(headers={"Authorization": f"Basic {encoded}"})
