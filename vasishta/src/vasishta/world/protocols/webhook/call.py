"""A webhook as the agent asks for it: a service, what to listen for, what each event does."""

from pydantic import BaseModel, Field

from vasishta.world.protocols.webhook.outcome import Outcome
from vasishta.world.protocols.webhook.webhook import Registration


class WebhookCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to listen to, by name.")
    label: str = Field(min_length=1, description="A short name for this webhook, the user's.")
    outcome: Outcome = Field(description="What each event does: notify, or action.")
    registration: Registration | None = Field(
        default=None,
        description="The service's own create-webhook call, from its documentation. Our "
        "address and the signing secret are placed in it for you. Leave it out for a "
        "service with no such call.",
    )
