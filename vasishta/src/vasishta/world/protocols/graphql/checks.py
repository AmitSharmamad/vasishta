"""Before anything is sent: the address is the service's, the headers allowed, the call a POST."""

from pydantic import BaseModel

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.graphql.call import GraphqlCall
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.protocols.rest.checks import Prepared, kept
from vasishta.world.security.api.calling import Calling, check_url
from vasishta.world.security.auth import Auth


def check(call: GraphqlCall, config: BaseModel, auth: Auth) -> Prepared:
    """The call as the one JSON POST GraphQL goes by; the vendor holds it to its schema."""
    if not isinstance(config, GraphqlConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not called over GraphQL")
    if not isinstance(auth.config, Calling):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no way to be called")
    check_url(str(config.url), auth.config.allowed_hosts)
    return Prepared(
        method="POST",
        url=str(config.url),
        headers=kept(call.headers, auth.config.allowed_headers),
        body={"query": call.query, "variables": call.variables},
        timeouts=config.timeouts,
    )
