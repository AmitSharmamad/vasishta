"""What came back, one shape for a reply, a cursor and an error; long answers become files."""

import json

from bson import decode, json_util
from pydantic import BaseModel, JsonValue

from vasishta.config import Config
from vasishta.world.databases.mongodb.call import JSON
from vasishta.world.databases.mongodb.send import RAW, Ended, Sent
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a value shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64
#: What a replica set adds to every reply for its drivers' own use.
NOISE = frozenset({"$clusterTime", "operationTime"})
WHOLE = RAW.with_options(document_class=dict)


class Failure(BaseModel):
    """What the database said went wrong, in its own words."""

    model_config = {"frozen": True}

    code: int | None = None
    #: The code's name; a write error inside a reply has none.
    name: str | None = None
    message: str


class MongodbResponse(BaseModel):
    """Values are in relaxed Extended JSON: every number exact, each other type under its name."""

    model_config = {"frozen": True}

    #: The reply as it came; none for a cursor read without fault, whose documents are the answer.
    body: dict[str, JsonValue] | None = None
    documents: list[JsonValue] | None = None
    elapsed_ms: int
    #: The first thing that failed; a write can fail inside a reply that says ok.
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def kept(config: Config, value: object) -> object:
    """The value with every long run of bytes in it the file it was kept in."""
    out = value
    if isinstance(value, dict):
        out = {name: kept(config, one) for name, one in value.items()}
    elif isinstance(value, list):
        out = [kept(config, one) for one in value]
    elif isinstance(value, bytes) and len(value) > INLINE_BYTES:
        out = stage(config, value, UNKNOWN, None).model_dump(mode="json")
    return out


def shown(config: Config, raw: bytes) -> dict[str, JsonValue]:
    """A document as JSON, its keys in the order it holds them."""
    text = json_util.dumps(kept(config, decode(raw, WHOLE)), json_options=JSON)
    made: dict[str, JsonValue] = json.loads(text)
    return made


def failure(reply: dict[str, JsonValue]) -> Failure | None:
    """The reply's own error, or the first of the writes in it that failed."""
    inner = reply.get("writeErrors")
    faults = [*(inner if isinstance(inner, list) else []), reply.get("writeConcernError")]
    for one in [reply, *faults]:
        if isinstance(one, dict) and "errmsg" in one:
            return Failure.model_validate(
                {"code": one.get("code"), "name": one.get("codeName"), "message": one["errmsg"]}
            )
    return None


def read(sent: Sent, config: Config, limit: int) -> MongodbResponse:
    """The response; `limit` is the most characters it may take before the answer is a file."""
    reply = {} if sent.reply is None else shown(config, sent.reply)
    body = {name: value for name, value in reply.items() if name not in NOISE}
    documents = None if sent.documents is None else [shown(config, one) for one in sent.documents]
    out = MongodbResponse(elapsed_ms=sent.elapsed_ms, error=failure(body), ended=sent.ended)
    inline = out.model_copy(update={"body": body or None, "documents": documents})
    if len(inline.model_dump_json()) > limit:
        answer = body if documents is None else documents
        whole = json.dumps(answer, ensure_ascii=False).encode()
        file = stage(config, whole, "application/json", "answer.json")
        return out.model_copy(update={"file": file})
    return inline
