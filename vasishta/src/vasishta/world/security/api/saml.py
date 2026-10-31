"""SAML bearer: an assertion from the identity provider, exchanged at the vendor for a token."""

from datetime import datetime
from typing import Literal

from pydantic import HttpUrl, SecretStr

from vasishta.world.security.api.calling import Attachment, Calling, Request


class Saml(Calling):
    type: Literal["saml"] = "saml"
    token_url: HttpUrl
    issuer: str
    certificate: str
    audience: str
    entity_id: str

    def attach(self, secret: SecretStr, request: Request, now: datetime) -> Attachment:
        """The exchanged token rides as a bearer; the assertion itself never rides a call."""
        return Attachment(headers={"Authorization": f"Bearer {secret.get_secret_value()}"})
