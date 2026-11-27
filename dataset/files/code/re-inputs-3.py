"""What the ETA model needs to know about one stop."""

from dataclasses import dataclass

#: Minutes spent at a stop when an account sets none.
DEFAULT_SERVICE_MINUTES = 4


@dataclass(frozen=True)
class EtaInputs:
    stop_id: str
    drive_minutes: float
    #: Required, so a refactor cannot drop it and let the default fill in silently.
    service_minutes: float

    @classmethod
    def for_stop(cls, stop, account):
        return cls(
            stop_id=stop.id,
            drive_minutes=stop.drive_minutes,
            service_minutes=account.service_minutes or DEFAULT_SERVICE_MINUTES,
        )
