"""Before anything is sent: the service is an Elasticsearch, its path whole, its address allowed."""

import json
from dataclasses import dataclass

import httpx
from pydantic import BaseModel, JsonValue

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.elasticsearch.call import ElasticsearchCall
from vasishta.world.databases.elasticsearch.config import ElasticsearchConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.calling import Request, check_url
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth

#: What _bulk and _msearch take: one JSON value on each line.
NDJSON = "application/x-ndjson"
JSON = "application/json"
#: What a URL reads as the end of its path: the rest would go as a query, or not at all.
ENDS = ("#", "?")


@dataclass(frozen=True)
class Prepared:
    """The call with its checks behind it: the request, how it signs in, how long it may take."""

    request: Request
    scheme: Key | Basic
    timeouts: Timeouts


def written(body: JsonValue) -> tuple[bytes, str]:
    """The body as it goes: a list a line for each item, anything else one JSON value."""
    if isinstance(body, list):
        lines = "".join(json.dumps(one, ensure_ascii=False) + "\n" for one in body)
        return lines.encode(), NDJSON
    return json.dumps(body, ensure_ascii=False).encode(), JSON


def located(call: ElasticsearchCall, config: ElasticsearchConfig) -> httpx.URL:
    """The service's address, the path as written and the query; a path a URL cuts refuses."""
    if not call.path.startswith("/"):
        raise Refused(Refusal.MALFORMED_CALL, "path must start with '/'")
    if any(one in call.path for one in ENDS):
        message = "path takes no '#' or '?': write them as %23 and %3F, and put values in query"
        raise Refused(Refusal.MALFORMED_CALL, message)
    try:
        return httpx.URL(str(config.url).rstrip("/") + call.path).copy_merge_params(call.query)
    except httpx.InvalidURL as error:
        raise Refused(Refusal.MALFORMED_CALL, f"path is not one a URL can hold: {error}") from None


def check(call: ElasticsearchCall, config: BaseModel, auth: Auth) -> Prepared:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, ElasticsearchConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not an Elasticsearch")
    if not isinstance(auth.config, Key | Basic):
        message = f"{call.service} has no API key or user to sign in with"
        raise Refused(Refusal.MALFORMED_CALL, message)
    url = located(call, config)
    check_url(str(url), auth.config.allowed_hosts)
    request = Request(method=call.method, url=str(url))
    if call.body is not None:
        body, kind = written(call.body)
        request = request.model_copy(update={"headers": {"content-type": kind}, "body": body})
    return Prepared(request, auth.config, config.timeouts)
