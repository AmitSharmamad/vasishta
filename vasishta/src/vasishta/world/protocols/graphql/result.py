"""What came back: the data and the errors apart, and data too big a file with the errors kept."""

import json
import sys

from httpx import codes
from pydantic import BaseModel, Field, JsonValue

from vasishta.config import Config
from vasishta.world.protocols.rest import result as rest
from vasishta.world.protocols.rest.send import Ended, Sent
from vasishta.world.sandbox.files import File, stage

#: The most errors shown beside a file: a list that fails item by item says the same each time.
ERRORS_MOST = 10


def empty(value: JsonValue) -> bool:
    """Null, or an object of nulls: some vendors group their operations under one field."""
    if isinstance(value, dict):
        return all(empty(one) for one in value.values())
    return value is None


class GraphqlResponse(BaseModel):
    model_config = {"frozen": True}

    status: int
    reason: str
    elapsed_ms: int
    headers: dict[str, str] = Field(default_factory=dict)
    data: dict[str, JsonValue] | None = None
    errors: list[JsonValue] = Field(default_factory=list)
    #: What else it answered: extensions, or a body that is not GraphQL's.
    body: JsonValue = None
    file: File | None = None
    ended: Ended = "closed"

    @property
    def failed(self) -> bool:
        """An error status, or errors with nothing beside them, which GraphQL sends under 200."""
        return self.status >= codes.BAD_REQUEST or (bool(self.errors) and empty(self.data))

    def coded(self, code: str) -> bool:
        """Whether an error carries this code, where Apollo's servers put it."""
        found = [one.get("extensions") for one in self.errors if isinstance(one, dict)]
        return any(isinstance(one, dict) and one.get("code") == code for one in found)


def parted(body: JsonValue) -> dict[str, JsonValue]:
    """The answer's data, its errors, and whatever else it holds."""
    if not isinstance(body, dict):
        return {"body": body}
    data, errors = body.get("data"), body.get("errors")
    known: dict[str, JsonValue] = {}
    if isinstance(data, dict):
        known["data"] = data
    if isinstance(errors, list):
        known["errors"] = errors
    other = {name: value for name, value in body.items() if name not in {*known, "data"}}
    return {**known, "body": other or None}


def read(sent: Sent, secrets: list[str], config: Config, limit: int) -> GraphqlResponse:
    """The response; `limit` is the most characters it may take before the answer is a file."""
    came = rest.read(sent, secrets, config, sys.maxsize)
    out = GraphqlResponse.model_validate(
        {**came.model_dump(exclude={"url", "body"}), **parted(came.body)}
    )
    if len(out.model_dump_json()) <= limit:
        return out
    whole = json.dumps(came.body, ensure_ascii=False).encode()
    file = stage(config, whole, "application/json", "answer.json")
    few = out.errors[:ERRORS_MOST]
    return out.model_copy(update={"data": None, "errors": few, "body": None, "file": file})
