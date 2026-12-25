"""Before anything is sent: the address is the service's, the headers allowed, the body JSON."""

from pydantic import BaseModel, JsonValue

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.graphql.call import GraphqlCall
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.security.api.calling import Calling, check_url
from vasishta.world.security.auth import Auth

#: The answers a client says it reads: GraphQL's own, then the plain JSON of an older server.
ACCEPT = "application/graphql-response+json, application/json;q=0.9"
JSON = "application/json"
#: The two headers GraphQL fixes, so not the agent's to write.
FIXED = frozenset({"accept", "content-type"})


class Prepared(BaseModel):
    """The call with every check behind it: the address, the headers that may go, the body."""

    model_config = {"frozen": True}

    url: str
    headers: dict[str, str]
    body: dict[str, JsonValue]
    timeouts: Timeouts


def kept(headers: dict[str, str], allowed: list[str]) -> dict[str, str]:
    """The headers the service allows, and GraphQL's Accept; a body of another type refuses."""
    types = [value for name, value in headers.items() if name.lower() == "content-type"]
    if any(one.partition(";")[0].strip().lower() != JSON for one in types):
        message = "a GraphQL call goes as application/json; leave Content-Type out"
        raise Refused(Refusal.MALFORMED_CALL, message)
    names = {name.lower() for name in allowed} - FIXED
    own = {name: value for name, value in headers.items() if name.lower() in names}
    return {**own, "Accept": ACCEPT}


def check(call: GraphqlCall, config: BaseModel, auth: Auth) -> Prepared:
    """The call as the one JSON POST GraphQL goes by; the vendor holds it to its schema."""
    if not isinstance(config, GraphqlConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not called over GraphQL")
    if not isinstance(auth.config, Calling):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no way to be called")
    check_url(str(config.url), auth.config.allowed_hosts)
    return Prepared(
        url=str(config.url),
        headers=kept(call.headers, auth.config.allowed_headers),
        body={"query": call.query, "variables": call.variables},
        timeouts=config.timeouts,
    )
