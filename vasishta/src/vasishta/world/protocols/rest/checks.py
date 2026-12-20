"""Before anything is sent: the call is well formed, the URL the service's, the headers allowed."""

from urllib.parse import quote

from pydantic import BaseModel, Field

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.rest.call import Body, Query, RestCall
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.api.calling import Calling, check_url
from vasishta.world.security.auth import Auth

NO_BODY = frozenset({"GET", "HEAD"})
ALWAYS_ALLOWED = frozenset({"content-type"})


class Prepared(BaseModel):
    """The call with every check behind it: the exact URL, the headers that may go, the body."""

    model_config = {"frozen": True}

    method: str
    url: str
    headers: dict[str, str] = Field(default_factory=dict)
    query: Query = Field(default_factory=dict)
    body: Body | None = None
    timeouts: Timeouts = Timeouts()


def path(call: RestCall) -> str:
    """Each placeholder takes its value as one encoded segment; '/' and '?' arrive as data."""
    if not call.endpoint.startswith("/"):
        raise Refused(Refusal.MALFORMED_CALL, "endpoint must be a path starting with '/'")
    filled = call.endpoint
    for name, value in call.path_params.items():
        filled = filled.replace("{" + name + "}", quote(str(value), safe=""))
    return filled


def kept(headers: dict[str, str], allowed: list[str]) -> dict[str, str]:
    """Only the service's allowed header names go; Host or a method override never can."""
    names = {name.lower() for name in allowed} | ALWAYS_ALLOWED
    return {name: value for name, value in headers.items() if name.lower() in names}


def check(call: RestCall, config: BaseModel, auth: Auth) -> Prepared:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, RestConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not called over REST")
    if not isinstance(auth.config, Calling):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no way to be called")
    if call.method in NO_BODY and call.body is not None:
        raise Refused(Refusal.MALFORMED_CALL, f"{call.method} takes no body")
    url = str(config.url).rstrip("/") + path(call)
    check_url(url, auth.config.allowed_hosts)
    return Prepared(
        method=call.method,
        url=url,
        headers=kept(call.headers, auth.config.allowed_headers),
        query=call.query_params,
        body=call.body,
        timeouts=config.timeouts,
    )
