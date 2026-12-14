"""Search: find the operations of installed services, or their apps, that do what is needed."""

from functools import partial
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.kernel.citation.log import Click
from vasishta.world.services.search.call import Apps, Found, SearchCall
from vasishta.world.services.search.search import apps, rank

NAME = "search"
DESCRIPTION = (
    "Search the installed services' documents by meaning. A word that names a service scopes "
    "the search to it; a service name alone lists its operations. Quotes, -word and OR make "
    "it literal. kind app finds the installed apps instead, each with its service."
)


def reads(call: BaseModel) -> bool:
    return isinstance(call, SearchCall)


TRAITS = Traits(reads=reads, sends_out=False, untrusted=False)


async def search[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: SearchCall
) -> Found | Apps:
    """The ranking, lifted by what this user's calls rested on after searches like this one."""
    if call.kind == "app":
        return await apps(host, connection, call)
    embedder = host.config.embedder
    past = partial(Click.lifted, connection, user_id, embedder.model, embedder.alike)
    return await rank(host, connection, call, await Click.standings(connection, user_id), past)
