"""What came back, one shape for every status; a body too big, binary or cut becomes a file."""

import json
from email.message import Message
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, Field, JsonValue

from vasishta.config import Config
from vasishta.world.protocols.rest.send import Sent
from vasishta.world.sandbox.files import File, stage

Ended = Literal["closed", "deadline", "cap", "dropped"]

#: Cookies are session material, not facts about the call.
DROPPED = frozenset({"set-cookie", "set-cookie2"})
HIDDEN = "[secret]"


class Response(BaseModel):
    model_config = {"frozen": True}

    status: int
    reason: str
    url: str
    elapsed_ms: int
    headers: dict[str, str] = Field(default_factory=dict)
    body: JsonValue = None
    file: File | None = None
    ended: Ended = "closed"


def redact(text: str, secrets: list[str]) -> str:
    """Longest first, so a header value hides whole before the bare secret inside it."""
    for secret in sorted(secrets, key=len, reverse=True):
        if secret:
            text = text.replace(secret, HIDDEN)
    return text


def content_type(response: httpx.Response) -> str:
    """The declared type; none declared is a stream of bytes."""
    declared = response.headers.get("content-type", "").partition(";")[0].strip().lower()
    return declared or "application/octet-stream"


def is_text(declared: str) -> bool:
    return declared.startswith("text/") or declared.endswith(("json", "xml"))


def filename(response: httpx.Response) -> str | None:
    """The name the server gave in Content-Disposition, else the last segment of the URL's path."""
    message = Message()
    message["content-disposition"] = response.headers.get("content-disposition", "")
    return message.get_filename() or Path(urlsplit(str(response.url)).path).name or None


def kept(headers: httpx.Headers, secrets: list[str]) -> dict[str, str]:
    """Every response header by its lowercase name, repeats joined, minus cookies and echoes."""
    out: dict[str, str] = {}
    for name, value in headers.multi_items():
        key = name.lower()
        if key in DROPPED or any(secret and secret in value for secret in secrets):
            continue
        out[key] = f"{out[key]}, {value}" if key in out else value
    return out


def decode(raw: bytes, response: httpx.Response) -> str:
    try:
        return raw.decode(response.encoding or "utf-8", errors="replace")
    except LookupError:
        return raw.decode("utf-8", errors="replace")


def read(sent: Sent, secrets: list[str], config: Config, limit: int) -> Response:
    """The response; `limit` is the most characters it may take before the body is a file."""
    response = sent.response
    declared = content_type(response)
    out = Response(
        status=response.status_code,
        reason=response.reason_phrase,
        url=redact(str(response.request.url), secrets),
        elapsed_ms=sent.elapsed_ms,
        headers=kept(response.headers, secrets),
        ended=sent.ended,
    )
    if not sent.raw:
        return out
    name = filename(response)
    if not is_text(declared) or sent.ended != "closed":
        return out.model_copy(update={"file": stage(config, sent.raw, declared, name)})
    text = redact(decode(sent.raw, response), secrets)
    try:
        body: JsonValue = json.loads(text)
    except ValueError:
        body = text
    inline = out.model_copy(update={"body": body})
    too_big = len(inline.model_dump_json()) > limit
    if too_big:
        inline = out.model_copy(update={"file": stage(config, text.encode(), declared, name)})
    return inline
