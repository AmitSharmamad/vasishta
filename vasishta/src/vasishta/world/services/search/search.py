"""Rank: read the query, scope, one side, load and lift the hits, page. Read: documents by key.

Apps are ranked by the same sides over every installed app, with no lift.
"""

from collections import Counter
from collections.abc import Collection
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row

from vasishta.host import Host
from vasishta.world.apps.registry import address
from vasishta.world.core.described import Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.services.search.call import (
    AppHit,
    Apps,
    FetchCall,
    Found,
    Hit,
    Past,
    SearchCall,
    Side,
    Standing,
    Standings,
)
from vasishta.world.services.search.dense import dense
from vasishta.world.services.search.lexical import lexical
from vasishta.world.services.search.query import Query
from vasishta.world.services.service import Service

#: How far a side reaches: the total and the facets count what it holds.
REACH = 100
#: A score leaves with this many decimals, so equal ranks print equal wherever they run.
DECIMALS = 6
#: What a document the user's calls rested on after a search like this one scores: a quarter more,
#: so that it rises among its near neighbours and no further; words first.
MOST = 1.25
LOAD = """
    SELECT d.id, s.name AS service, d.key, d.searchable
    FROM world.documents d JOIN world.services s ON s.id = d.service_id
    WHERE d.id = ANY(%s)
"""
LISTING = """
    SELECT d.id, 0.0 AS score
    FROM world.documents d JOIN world.services s ON s.id = d.service_id
    WHERE (%(service_ids)s::uuid[] IS NULL OR d.service_id = ANY(%(service_ids)s))
    ORDER BY s.name, d.key
    LIMIT %(limit)s
"""
DOCUMENTS = """
    SELECT d.id, d.key, d.searchable, d.content, d.hitl FROM world.documents d
    WHERE d.service_id = %s AND d.key = ANY(%s)
"""
#: Every installed app in scope, the desktop's and the packages', by one side's score; ties break
#: on the name. A scope of services keeps the apps of those services.
APP = """
    SELECT a.name, a.description, a.opens, a.entry, s.name AS service, {score} AS score
    FROM world.apps a LEFT JOIN world.services s ON s.id = a.service_id
    WHERE (%(service_ids)s::uuid[] IS NULL OR a.service_id = ANY(%(service_ids)s))
      AND {match}
    ORDER BY score DESC, a.name
    LIMIT %(limit)s
"""
#: An app's words for the lexical side: its name, its line, and the types it opens.
WORDS = (
    "to_tsvector('english', a.name || ' ' || a.description || ' ' || array_to_string(a.opens, ' '))"
)
ASKED = "websearch_to_tsquery('english', %(query)s)"
APPS: dict[Side, str] = {
    "dense": APP.format(score="1 - (a.vector <=> %(vector)s::vector)", match="a.model = %(model)s"),
    "lexical": APP.format(score=f"ts_rank_cd({WORDS}, {ASKED})", match=f"{WORDS} @@ {ASKED}"),
    "listing": APP.format(score="0.0", match="true"),
}
Ranked = list[tuple[UUID, float]]


async def installed[Row](connection: AsyncConnection[Row]) -> set[str]:
    return {s.name for s in await Service.installed(connection) if s.state == "current"}


async def scope[Row](connection: AsyncConnection[Row], names: list[str]) -> list[UUID] | None:
    """The named services' ids, in order, or none for every service; an uninstalled one refuses."""
    if not names:
        return None
    return [(await Service.get(connection, name)).id for name in names]


def facets(hits: list[Hit], names: list[str]) -> dict[str, int]:
    """Matches per service: in the order asked, or by most matches when every service was."""
    counted = Counter(hit.service for hit in hits)
    if names:
        return {name: counted.get(name, 0) for name in names}
    return dict(sorted(counted.items(), key=lambda item: (-item[1], item[0])))


async def listing[Row](
    connection: AsyncConnection[Row], service_ids: list[UUID] | None, limit: int
) -> Ranked:
    """Every document in scope by service then key: what a bare service name asks for."""
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(LISTING, {"service_ids": service_ids, "limit": limit})
        return [(row["id"], float(row["score"])) for row in await cursor.fetchall()]


def chosen(query: Query) -> Side:
    """A literal query takes the lexical side, words the dense side, no words the listing."""
    if query.literal:
        return "lexical"
    return "dense" if query.text else "listing"


async def side[Row](
    host: Host,
    connection: AsyncConnection[Row],
    service_ids: list[UUID] | None,
    query: Query,
    vector: list[float] | None,
) -> Ranked:
    """The chosen side's ranking of the documents in scope, best first, given the query's vector."""
    if chosen(query) == "lexical":
        return await lexical(connection, service_ids, query.text, REACH)
    if vector is not None:
        return await dense(connection, service_ids, host.config.embedder.model, vector, REACH)
    return await listing(connection, service_ids, REACH)


def weighed(score: float, *, lifted: bool) -> float:
    """The side's score, a quarter more for a lifted document; a zero or less stays."""
    return score * MOST if lifted and score > 0 else score


def hit(row: DictRow, score: float, standing: Standing, *, lifted: bool) -> Hit:
    """One loaded row as a hit: its score, lifted or not, and its standing shown beside it."""
    return Hit(
        id=row["id"],
        service=str(row["service"]),
        key=str(row["key"]),
        searchable=str(row["searchable"]),
        score=round(weighed(score, lifted=lifted), DECIMALS),
        shown=standing.shown,
        used=standing.used,
    )


async def load[Row](
    connection: AsyncConnection[Row],
    ranked: Ranked,
    standings: Standings,
    lifted: Collection[tuple[str, str]] = frozenset(),
) -> list[Hit]:
    """The hit for each ranked id, lifted and ranked again; ties break as the sides break them."""
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(LOAD, ([document_id for document_id, _ in ranked],))
        rows = {row["id"]: row for row in await cursor.fetchall()}
    hits = []
    for document_id, score in ranked:
        row = rows[document_id]
        document = (str(row["service"]), str(row["key"]))
        standing = standings.get(document, Standing())
        hits.append(hit(row, score, standing, lifted=document in lifted))
    return sorted(hits, key=lambda one: (-one.score, one.service, one.key))


async def rank[Row](
    host: Host,
    connection: AsyncConnection[Row],
    call: SearchCall,
    standings: Standings | None = None,
    past: Past | None = None,
) -> Found:
    """The scope the call names, else the query's; one side within it, lifted; then the page."""
    known = set() if call.services else await installed(connection)
    query = Query.of(call.query, known)
    names = call.services or list(query.named)
    service_ids = await scope(connection, names)
    vector = (await host.embed([query.text]))[0] if chosen(query) == "dense" else None
    ranked = await side(host, connection, service_ids, query, vector)
    lifted = await past(vector) if past is not None and vector is not None else set()
    hits = await load(connection, ranked, standings or {}, lifted)
    page = hits[call.offset : call.offset + call.limit]
    return Found(
        query=call.query,
        side=chosen(query),
        services=names,
        facets=facets(hits, names),
        count=len(page),
        total=len(hits),
        offset=call.offset,
        hits=page,
        vector=vector,
    )


async def apps[Row](host: Host, connection: AsyncConnection[Row], call: SearchCall) -> Apps:
    """The installed apps in the scope the call or the query names, by the side the query takes."""
    known = set() if call.services else await installed(connection)
    query = Query.of(call.query, known)
    names = call.services or list(query.named)
    taken = chosen(query)
    vector = (await host.embed([query.text]))[0] if taken == "dense" else None
    values = {
        "service_ids": await scope(connection, names),
        "query": query.text,
        "vector": None if vector is None else str(vector),
        "model": host.config.embedder.model,
        "limit": REACH,
    }
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(APPS[taken], values)
        hits = [
            AppHit(
                id=row["name"],
                service=row["service"],
                description=row["description"],
                opens=row["opens"],
                address=address(row["entry"]),
                score=round(float(row["score"]), DECIMALS),
            )
            for row in await cursor.fetchall()
        ]
    page = hits[call.offset : call.offset + call.limit]
    return Apps(
        query=call.query,
        side=taken,
        services=names,
        count=len(page),
        total=len(hits),
        offset=call.offset,
        hits=page,
    )


async def read[Row](
    connection: AsyncConnection[Row], service_id: UUID, call: FetchCall
) -> list[Document]:
    """The documents for these keys, in the order asked; a key the service lacks refuses."""
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(DOCUMENTS, (service_id, call.keys))
        documents = {
            row["key"]: Document(
                key=row["key"],
                searchable=row["searchable"],
                content=row["content"],
                hitl=row["hitl"],
                pointer=row["id"],
            )
            for row in await cursor.fetchall()
        }
    missing = [key for key in call.keys if key not in documents]
    if missing:
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no {', '.join(missing)}")
    return [documents[key] for key in call.keys]
