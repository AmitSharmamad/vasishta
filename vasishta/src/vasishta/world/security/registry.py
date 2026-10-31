"""Every way a service can be proven. A new scheme is a new file and one line here."""

from typing import Annotated

from pydantic import Field

from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.api.public import Public
from vasishta.world.security.api.saml import Saml
from vasishta.world.security.api.signed import Signed
from vasishta.world.security.webhook.ed25519 import Ed25519
from vasishta.world.security.webhook.hmac import Hmac
from vasishta.world.security.webhook.token import Token
from vasishta.world.security.websocket.handshake import Handshake

AuthConfig = Annotated[
    Public | OAuth | Key | Basic | Saml | Signed | Connection | Hmac | Ed25519 | Token | Handshake,
    Field(discriminator="type"),
]
