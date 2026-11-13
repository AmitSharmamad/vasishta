"""What the three timer tools take and answer; the model names a timer as timer#hash."""

from datetime import UTC, datetime

from cronsim import CronSim, CronSimError
from pydantic import BaseModel, Field, field_validator

from vasishta.pointers import TimerId, TimerPointer
from vasishta.world.protocols.webhook.outcome import Outcome


class ScheduleCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    id: TimerPointer | None = Field(
        default=None, description="To change a timer: its id. Leave out to make a new one."
    )
    label: str = Field(min_length=1, description="A short name for this timer, the user's.")
    cron: str = Field(description="When it fires: five fields, minute to weekday, in UTC.")
    outcome: Outcome = Field(description="What each fire does: notify, or action.")

    @field_validator("cron")
    @classmethod
    def parses(cls, line: str) -> str:
        try:
            CronSim(line, datetime.now(UTC))
        except CronSimError as error:
            raise ValueError(str(error)) from error
        return line


class ScheduledCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    query: str | None = Field(
        default=None, description="What you are looking for, in your words; leave out for all."
    )
    count: int = Field(default=10, ge=1, le=50)


class UnscheduleCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    id: TimerPointer


class Kept(BaseModel):
    """A timer as the model sees it: its id, its label, its line, what a fire does, its state."""

    model_config = {"frozen": True}

    id: TimerId
    label: str
    cron: str
    outcome: Outcome
    state: str


class Found(Kept):
    similarity: float | None
