"""The closed list of reasons a step stops, the exception that carries one, and its envelope."""

import json
from enum import StrEnum


class Refusal(StrEnum):
    UNKNOWN_SERVICE = "unknown_service"
    MALFORMED_CALL = "malformed_call"
    HOST_NOT_ALLOWED = "host_not_allowed"
    AUTH_MISSING = "auth_missing"
    CREDENTIAL_MISSING = "credential_missing"
    SIGN_IN_REQUIRED = "sign_in_required"
    CREDENTIAL_EXPIRED = "credential_expired"
    CREDENTIAL_REJECTED = "credential_rejected"
    PAYLOAD_INVALID = "payload_invalid"
    TOO_LARGE = "too_large"
    NOT_LIVE = "not_live"
    NOT_ALLOWED = "not_allowed"
    UNREACHABLE = "unreachable"


class Refused(Exception):
    def __init__(self, refusal: Refusal, message: str) -> None:
        super().__init__(f"{refusal}: {message}")
        self.refusal = refusal
        self.message = message


def envelope(refused: Refused) -> str:
    """A refusal as a tool answers it: the reason and the message, as JSON."""
    return json.dumps({"refusal": refused.refusal, "message": refused.message})
