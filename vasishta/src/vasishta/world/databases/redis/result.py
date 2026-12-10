"""What came back: the reply as JSON, text as text, other bytes as base64; long answers as files."""

import base64
import json
import math

from pydantic import BaseModel, JsonValue

from vasishta.config import Config
from vasishta.world.databases.redis.send import Ended, Failure, Sent
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a value shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64


class RedisResponse(BaseModel):
    """Bytes that are UTF-8 come as text; other bytes as base64, or as the file they are kept in."""

    model_config = {"frozen": True}

    #: The reply as it came: a map as an object, a list or a set as a list; none for a null.
    reply: JsonValue = None
    elapsed_ms: int
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def written(config: Config, raw: bytes) -> JsonValue:
    """Bytes as their text, or as base64 when they are not text, or as a file when long too."""
    try:
        return raw.decode()
    except UnicodeDecodeError:
        if len(raw) > INLINE_BYTES:
            return stage(config, raw, UNKNOWN, None).model_dump(mode="json")
    return base64.b64encode(raw).decode()


def named(name: object) -> str:
    """A map's key as JSON takes it: a string, whatever Redis keyed the map by."""
    if isinstance(name, bytes):
        return name.decode(errors="backslashreplace")
    return str(name)


def scalar(config: Config, value: object) -> JsonValue:
    """One value; NaN and the infinities as their text, and an error inside a reply as its words."""
    if isinstance(value, bytes):
        return written(config, value)
    if isinstance(value, float):
        return value if math.isfinite(value) else str(value)
    return value if value is None or isinstance(value, bool | int) else str(value)


def shown(config: Config, value: object) -> JsonValue:
    """The reply as JSON, each map's keys in the order Redis gave them."""
    if isinstance(value, dict):
        return {named(name): shown(config, one) for name, one in value.items()}
    if isinstance(value, list):
        return [shown(config, one) for one in value]
    return scalar(config, value)


def read(sent: Sent, config: Config, limit: int) -> RedisResponse:
    """The response; `limit` is the most characters it may take before the reply is a file."""
    out = RedisResponse(elapsed_ms=sent.elapsed_ms, error=sent.error, ended=sent.ended)
    reply = shown(config, sent.reply)
    inline = out.model_copy(update={"reply": reply})
    if len(inline.model_dump_json()) > limit:
        whole = json.dumps(reply, ensure_ascii=False).encode()
        file = stage(config, whole, "application/json", "reply.json")
        return out.model_copy(update={"file": file})
    return inline
