"""How a vendor tests the address before sending traffic: each kind answers its own way."""

from typing import Annotated, ClassVar, Literal

from pydantic import BaseModel, Field

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.webhook.paths import at

ACCEPTED: dict[str, object] = {"status": "accepted"}
Starts = Literal["pending_handshake", "live"]


class Echo(BaseModel):
    """A request whose type matches is answered with a value from its body, and is not an event."""

    model_config = {"frozen": True}
    status: ClassVar[int] = 200
    starts: ClassVar[Starts] = "pending_handshake"

    kind: Literal["echo"] = "echo"
    match: str
    challenge_path: str
    reply_field: str

    def answer(self, event_type: str, payload: object) -> dict[str, object] | None:
        """The challenge under the field the vendor reads; none when this is an event."""
        if event_type != self.match:
            return None
        challenge = at(payload, self.challenge_path)
        if challenge is None:
            raise Refused(Refusal.PAYLOAD_INVALID, "the handshake has no challenge")
        return {self.reply_field: challenge}


class ExpectTest(BaseModel):
    """The vendor sends a test event first: it is accepted, and is not an event."""

    model_config = {"frozen": True}
    status: ClassVar[int] = 202
    starts: ClassVar[Starts] = "pending_handshake"

    kind: Literal["expect_test"] = "expect_test"
    match: str

    def answer(self, event_type: str, payload: object) -> dict[str, object] | None:
        return ACCEPTED if event_type == self.match else None


class NoHandshake(BaseModel):
    """Every request is an event, and a new webhook is live at once."""

    model_config = {"frozen": True}
    status: ClassVar[int] = 202
    starts: ClassVar[Starts] = "live"

    kind: Literal["none"] = "none"

    def answer(self, event_type: str, payload: object) -> dict[str, object] | None:
        return None


Handshake = Annotated[Echo | ExpectTest | NoHandshake, Field(discriminator="kind")]
