"""Rank: read the query, scope, one side, load and weigh the hits, page. Read: pieces by key."""

from collections import Counter
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row

from vasishta.host import Host
from vasishta.world.core.described import Piece
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.services.search.call import (
    FetchCall,
    Found,
    Hit,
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
#: Added to both counts of a document's use rate, so one seen in few chats keeps its rank.
PRIOR = 3
#: How far the rate may move a score: never below half, never above a quarter more; words first.
LEAST = 0.5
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
PIECES = """
    SELECT d.id, d.key, d.searchable, d.content, d.hitl FROM world.documents d
    WHERE d.service_id = %s AND d.key = ANY(%s)
"""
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
    host: Host, connection: AsyncConnection[Row], service_ids: list[UUID] | None, query: Query
) -> Ranked:
    """The chosen side's ranking of the documents in scope, best first."""
    which = chosen(query)
    if which == "lexical":
        return await lexical(connection, service_ids, query.text, REACH)
    if which == "dense":
        (vector,) = await host.embed([query.text])
        return await dense(connection, service_ids, host.config.embedder.model, vector, REACH)
    return await listing(connection, service_ids, REACH)


def weighed(score: float, standing: Standing) -> float:
    """The side's score times the document's use rate, held within bounds; a zero or less stays."""
    if score <= 0:
        return score
    rate = (standing.used + PRIOR) / (standing.shown + PRIOR)
    return score * min(max(rate, LEAST), MOST)


def hit(row: DictRow, score: float, standing: Standing) -> Hit:
    """One loaded row as a hit: its score weighed by its standing, the standing shown beside it."""
    return Hit(
        id=row["id"],
        service=str(row["service"]),
        key=str(row["key"]),
        searchable=str(row["searchable"]),
        score=round(weighed(score, standing), DECIMALS),
        shown=standing.shown,
        used=standing.used,
    )


async def load[Row](
    connection: AsyncConnection[Row], ranked: Ranked, standings: Standings
) -> list[Hit]:
    """The hit for each ranked id, weighed and ranked again; ties break as the sides break them."""
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(LOAD, ([document_id for document_id, _ in ranked],))
        rows = {row["id"]: row for row in await cursor.fetchall()}
    hits = []
    for document_id, score in ranked:
        row = rows[document_id]
        standing = standings.get((str(row["service"]), str(row["key"])), Standing())
        hits.append(hit(row, score, standing))
    return sorted(hits, key=lambda one: (-one.score, one.service, one.key))


async def rank[Row](
    host: Host,
    connection: AsyncConnection[Row],
    call: SearchCall,
    standings: Standings | None = None,
) -> Found:
    """The scope the call names, else the query's; one side within it, weighed; then the page."""
    known = set() if call.services else await installed(connection)
    query = Query.of(call.query, known)
    names = call.services or list(query.named)
    service_ids = await scope(connection, names)
    ranked = await side(host, connection, service_ids, query)
    hits = await load(connection, ranked, standings or {})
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
    )


async def read[Row](
    connection: AsyncConnection[Row], service_id: UUID, call: FetchCall
) -> list[Piece]:
    """The pieces for these keys, in the order asked; a key the service lacks refuses."""
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(PIECES, (service_id, call.keys))
        pieces = {
            row["key"]: Piece(
                key=row["key"],
                searchable=row["searchable"],
                content=row["content"],
                hitl=row["hitl"],
                pointer=row["id"],
            )
            for row in await cursor.fetchall()
        }
    missing = [key for key in call.keys if key not in pieces]
    if missing:
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no {', '.join(missing)}")
    return [pieces[key] for key in call.keys]
