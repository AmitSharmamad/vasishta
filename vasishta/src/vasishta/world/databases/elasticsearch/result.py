"""What came back: the status and the answer as it came; a cut or oversized answer is a file."""

import json

from pydantic import BaseModel, JsonValue

from vasishta.config import Config
from vasishta.world.databases.elasticsearch.send import Ended, Sent
from vasishta.world.sandbox.files import UNKNOWN, File, stage


class ElasticsearchResponse(BaseModel):
    model_config = {"frozen": True}

    status: int
    #: The answer as JSON, an error's included; as its text where it is not JSON.
    body: JsonValue = None
    elapsed_ms: int
    file: File | None = None
    ended: Ended = "closed"


def textual(kind: str) -> bool:
    """An answer read as text: one of text, JSON or XML; any other is kept as its bytes."""
    return kind.startswith("text/") or kind.endswith(("json", "xml"))


def answered(raw: bytes) -> JsonValue:
    """The answer as JSON, or as its text where it is not."""
    text = raw.decode(errors="replace")
    try:
        value: JsonValue = json.loads(text)
    except ValueError:
        return text
    return value


def read(sent: Sent, config: Config, limit: int) -> ElasticsearchResponse:
    """The response; `limit` is the most characters it may take before the answer is a file."""
    out = ElasticsearchResponse(status=sent.status, elapsed_ms=sent.elapsed_ms, ended=sent.ended)
    if not sent.raw:
        return out
    whole = sent.ended == "closed" and textual(sent.kind)
    inline = out.model_copy(update={"body": answered(sent.raw) if whole else None})
    if not whole or len(inline.model_dump_json()) > limit:
        file = stage(config, sent.raw, sent.kind or UNKNOWN, None)
        return out.model_copy(update={"file": file})
    return inline
