"""Search: find the operations of installed services that do what the agent needs."""

from functools import partial
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.kernel.citation.log import Click
from vasishta.world.services.search.call import Found, SearchCall
from vasishta.world.services.search.search import rank

NAME = "search"
DESCRIPTION = (
    "Search the installed services' documents by meaning. A word that names a service scopes "
    "the search to it; a service name alone lists its operations. Quotes, -word and OR make "
    "it literal."
)


def reads(call: BaseModel) -> bool:
    return isinstance(call, SearchCall)


TRAITS = Traits(reads=reads, sends_out=False, untrusted=False)


async def search[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: SearchCall
) -> Found:
    """The ranking, lifted by what this user's calls rested on after searches like this one."""
    embedder = host.config.embedder
    past = partial(Click.lifted, connection, user_id, embedder.model, embedder.alike)
    return await rank(host, connection, call, await Click.standings(connection, user_id), past)
