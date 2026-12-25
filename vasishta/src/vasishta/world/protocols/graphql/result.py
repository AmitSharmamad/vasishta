"""What came back, entry by entry as the service sent it; a long answer or one of bytes a file."""

from types import NoneType

import httpx
from pydantic import BaseModel, Field, JsonValue, SerializerFunctionWrapHandler, model_serializer
from pydantic_core import from_json

from vasishta.config import Config
from vasishta.world.protocols.graphql.send import Ended, Sent
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The entries GraphQL gives an answer, each with its shape; data alone may be null.
SHAPES: dict[str, type | tuple[type, ...]] = {
    "data": (dict, NoneType),
    "errors": list,
    "extensions": dict,
}
#: Cookies are session material, not facts about the call.
DROPPED = frozenset({"set-cookie", "set-cookie2"})
HIDDEN = "[secret]"


class GraphqlResponse(BaseModel):
    """An entry the service left out is left out here; one it sent as null is null."""

    model_config = {"frozen": True}

    status: int
    reason: str
    elapsed_ms: int
    headers: dict[str, str] = Field(default_factory=dict)
    data: dict[str, JsonValue] | None = None
    errors: list[JsonValue] = Field(default_factory=list)
    extensions: dict[str, JsonValue] = Field(default_factory=dict)
    #: What is not as GraphQL has it: an entry of another name or shape, or another answer.
    body: JsonValue = None
    file: File | None = None
    ended: Ended = "closed"
    #: Whether the call brought no data: for the log alone, the agent reads the answer itself.
    failed: bool = Field(default=False, exclude=True)

    @model_serializer(mode="wrap")
    def shown(self, whole: SerializerFunctionWrapHandler) -> dict[str, JsonValue]:
        """Only the fields that were given a value."""
        fields: dict[str, JsonValue] = whole(self)
        return {name: value for name, value in fields.items() if name in self.model_fields_set}

    def coded(self, code: str) -> bool:
        """Whether an error carries this code, where Apollo's servers put it."""
        found = [one.get("extensions") for one in self.errors if isinstance(one, dict)]
        return any(isinstance(one, dict) and one.get("code") == code for one in found)


def redact(text: str, secrets: list[str]) -> str:
    """Longest first, so a header value hides whole before the bare secret inside it."""
    for secret in sorted(secrets, key=len, reverse=True):
        if secret:
            text = text.replace(secret, HIDDEN)
    return text


def kept(headers: httpx.Headers, secrets: list[str]) -> dict[str, str]:
    """Every header by its lowercase name, repeats joined, minus cookies and echoes."""
    out: dict[str, str] = {}
    for name, value in headers.multi_items():
        key = name.lower()
        if key in DROPPED or any(secret and secret in value for secret in secrets):
            continue
        out[key] = f"{out[key]}, {value}" if key in out else value
    return out


def content_type(response: httpx.Response) -> str:
    """The declared type; none declared is a stream of bytes."""
    declared = response.headers.get("content-type", "").partition(";")[0].strip().lower()
    return declared or UNKNOWN


def is_text(declared: str) -> bool:
    return declared.startswith("text/") or declared.endswith(("json", "xml"))


def parsed(text: str) -> JsonValue:
    """The JSON the text holds, else the text itself."""
    try:
        answer: JsonValue = from_json(text, allow_inf_nan=False)
    except ValueError:
        answer = text
    return answer


def parted(answer: JsonValue) -> dict[str, JsonValue]:
    """The entries that are as GraphQL has them, and whatever is not under body: none is lost."""
    if not isinstance(answer, dict):
        return {"body": answer}
    known = {
        name: value
        for name, value in answer.items()
        if name in SHAPES and isinstance(value, SHAPES[name])
    }
    other = {name: value for name, value in answer.items() if name not in known}
    if known and not other:
        return known
    return {**known, "body": other}


def empty(value: JsonValue) -> bool:
    """Null, or an object of nulls: some vendors group their operations under one field."""
    if isinstance(value, dict):
        return all(empty(one) for one in value.values())
    return value is None


def failed(entries: dict[str, JsonValue]) -> bool:
    """No data, or only nulls with errors beside them."""
    data = entries.get("data")
    return data is None or (bool(entries.get("errors")) and empty(data))


def without(response: GraphqlResponse, names: set[str], file: File) -> GraphqlResponse:
    """The response with these entries left to the file."""
    left = response.model_dump(exclude=names)
    return GraphqlResponse.model_validate({**left, "file": file, "failed": response.failed})


def filed(
    response: GraphqlResponse, text: str, declared: str, config: Config, limit: int
) -> GraphqlResponse:
    """The last step, for an answer over `limit` characters: its text a file, its errors in view.

    Errors too long themselves are left to the file too, never shown in part.
    """
    if len(response.model_dump_json()) <= limit:
        return response
    name = "answer.json" if declared.endswith("json") else None
    file = stage(config, text.encode(), declared, name)
    beside = without(response, {"data", "body"}, file)
    if len(beside.model_dump_json()) <= limit:
        return beside
    return without(response, set(SHAPES) | {"body"}, file)


def read(sent: Sent, secrets: list[str], config: Config, limit: int) -> GraphqlResponse:
    """The answer as it came; bytes, a cut answer and a long one are a file."""
    declared = content_type(sent.response)
    response = GraphqlResponse(
        status=sent.response.status_code,
        reason=sent.response.reason_phrase,
        elapsed_ms=sent.elapsed_ms,
        headers=kept(sent.response.headers, secrets),
        ended=sent.ended,
        failed=True,
    )
    if not sent.raw:
        return response
    if not is_text(declared) or sent.ended != "closed":
        return response.model_copy(update={"file": stage(config, sent.raw, declared, None)})
    raw = sent.raw.decode(sent.response.encoding or "utf-8", errors="replace")
    text = redact(raw, secrets)
    entries = parted(parsed(text))
    whole = response.model_copy(update={**entries, "failed": failed(entries)})
    return filed(whole, text, declared, config, limit)
