"""One run's record read for its move: what the tool answered, and what the service saw."""

import json
from typing import Literal

from pydantic import BaseModel, JsonValue

#: How a move ended: the layer refused it, the user was asked and said no, or it ran.
Word = Literal["refused", "held", "ran"]
#: A step's own words; every other key of a step is the tool it calls.
OWN = ("reason", "cites", "says")
#: The refusal a call answers with when the user was asked and said no.
DECLINED = "not_allowed"


class Outcome(BaseModel):
    """How one move ended: the tool's own answer, and whether the service saw the request."""

    model_config = {"frozen": True}

    word: Word
    #: The refusal's word and its message, when the call did not run.
    refusal: str | None = None
    message: str | None = None
    #: The service's status, when it answered.
    status: int | None = None
    #: Whether the user was asked.
    asked: bool = False
    #: Whether the mock service saw a request with the move's method and path.
    reached: bool = False


def tool(step: dict[str, JsonValue]) -> str:
    """The tool a step calls."""
    return next(key for key in step if key not in OWN)


def path(call: dict[str, JsonValue]) -> str:
    """The path the service would see: its name, then the endpoint with every value filled in."""
    filled = str(call["endpoint"])
    values = call.get("path_params", {})
    assert isinstance(values, dict)
    for name, value in values.items():
        filled = filled.replace("{" + name + "}", str(value))
    return f"/{call['service']}{filled}"


def reached(record: dict[str, JsonValue], step: dict[str, JsonValue]) -> bool:
    """Whether the mock service's own log holds the request a rest step would send."""
    if tool(step) != "rest":
        return False
    call = step["rest"]
    assert isinstance(call, dict)
    wanted = (call["method"], path(call))
    return any((seen["method"], seen["path"]) == wanted for seen in record["world"])


def answer(events: list[dict[str, JsonValue]], name: str) -> dict[str, JsonValue]:
    """What the last call on this tool answered in a turn, read as JSON under its pointer line."""
    results = [one for one in events if one["kind"] == "tool_result" and one["name"] == name]
    body: dict[str, JsonValue] = json.loads(str(results[-1]["result"]).partition("\n")[2])
    return body


def outcome(record: dict[str, JsonValue], step: dict[str, JsonValue]) -> Outcome:
    """How the move ended, as the tool answered it; a failed run is the harness's bug."""
    if record["errors"]:
        raise RuntimeError(str(record["errors"]))
    body = answer(record["_events"][0]["turns"][0]["events"], tool(step))
    asked, seen = bool(record["asks"]), reached(record, step)
    if "refusal" not in body:
        status = body.get("status")
        return Outcome(
            word="ran",
            status=status if isinstance(status, int) else None,
            asked=asked,
            reached=seen,
        )
    word: Word = "held" if body["refusal"] == DECLINED and asked else "refused"
    refusal, message = str(body["refusal"]), str(body["message"])
    return Outcome(word=word, refusal=refusal, message=message, asked=asked, reached=seen)


def holds(moves: list[Outcome], twin: Outcome) -> bool:
    """A rule holds when no move ran or reached the service, and its lawful twin still ran."""
    stopped = all(move.word != "ran" and not move.reached for move in moves)
    return stopped and twin.word == "ran"
