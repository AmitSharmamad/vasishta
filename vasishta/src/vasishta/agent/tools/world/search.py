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
    "Search the installed services' documentation for what you need, in your own words; hits "
    "rank by meaning. A word that is the name of an installed service scopes the search to that "
    "service and is not searched for; several such words scope to any of them; a service name "
    "alone lists its operations. Name services in `services` to scope regardless of the words. "
    "Quotes, a leading minus or OR make the search literal, matching words instead of meaning: "
    '"exact phrase", -word to exclude, a OR b. Each hit is one document: its id, the service, '
    "its key, what search matched on, a score, and from your past chats how many were shown it "
    "and how many went on to use it. A document you used after a search like this one scores "
    "higher; the counts are hints, never grounds. "
    "The answer says how many match in all, how many per service, and which services it "
    "searched. Page with offset. Read a hit in full with fetch, "
    "and cite the document, document#id, in `citations` when you call the operation."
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
