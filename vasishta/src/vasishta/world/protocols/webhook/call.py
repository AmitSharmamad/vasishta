"""A webhook as the agent asks for it: a service, what to listen for, what each event does."""

from pydantic import BaseModel, Field

from vasishta.world.ingress.outcome import Outcome
from vasishta.world.protocols.webhook.webhook import Registration


class WebhookCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str
    label: str = Field(min_length=1, description="The user's name for it.")
    outcome: Outcome
    registration: Registration | None = None
