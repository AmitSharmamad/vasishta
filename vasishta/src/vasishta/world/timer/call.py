"""What the three timer tools take and answer; the model names a timer as timer#hash."""

from datetime import UTC, datetime

from cronsim import CronSim, CronSimError
from pydantic import BaseModel, Field, field_validator

from vasishta.pointers import TimerId, TimerPointer
from vasishta.world.ingress.outcome import Outcome


class ScheduleCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    id: TimerPointer | None = None
    label: str = Field(min_length=1, description="The user's name for it.")
    cron: str = Field(description="Five fields, minute to weekday, in UTC.")
    outcome: Outcome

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

    query: str | None = None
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
