"""The documents as the user reads them: a search, its measure, a service's, one document."""

from dataclasses import dataclass
from functools import partial
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.agent.http.users import Me, who
from vasishta.host import Connections, Host
from vasishta.kernel.citation.log import Click
from vasishta.kernel.citation.measure import Measure
from vasishta.pointers import DocumentId, bare, prefixed, shown
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.services.search.call import LIMIT_MOST, Found, SearchCall
from vasishta.world.services.search.search import rank


class Results(Found):
    """The page's search: the ranking as the tool reads it, and per hit the chats that used it."""

    #: By hit id: the user's chats in which a cited call on the document held up.
    used: dict[str, int]


#: One document by the id search shows, with its service's name.
ONE = f"""
    SELECT s.name AS service, d.id, d.key, d.searchable, d.content
    FROM world.documents d JOIN world.services s ON s.id = d.service_id
    WHERE {prefixed("d.id")} = %s
"""


#: One service's documents by name, each by the id search shows and its key, in key order.
LISTED = """
    SELECT d.id, d.key
    FROM world.documents d JOIN world.services s ON s.id = d.service_id
    WHERE s.name = %s
    ORDER BY d.key
"""


class Entry(BaseModel):
    """One document in its service's folder: the id the model sees and its key."""

    model_config = {"frozen": True}

    id: DocumentId
    key: str


class Rendered(BaseModel):
    """One document as the row holds it: the id the model sees, key, searchable, content."""

    model_config = {"frozen": True}

    service: str
    id: DocumentId
    key: str
    searchable: str
    content: str


@dataclass(frozen=True)
class Documents:
    host: Host
    connections: Connections

    def routes(self) -> APIRouter:
        """The search, its measure, one service's documents and one document, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/search", self.find, methods=["GET"])
        route("/search/measure", self.measured, methods=["GET"])
        route("/services/{name}/documents", self.listed, methods=["GET"])
        route("/documents/{document}", self.one, methods=["GET"])
        return router

    async def find(
        self,
        me: Annotated[Me, Depends(who)],
        q: Annotated[str, Query(min_length=1)],
        services: str = "",
        offset: Annotated[int, Query(ge=0)] = 0,
        limit: Annotated[int, Query(ge=1, le=LIMIT_MOST)] = 5,
    ) -> Results:
        """GET /search?q=&services=a,b&offset=&limit=: the user's ranking, with each hit's uses."""
        names = [name.strip() for name in services.split(",") if name.strip()]
        call = SearchCall(query=q, services=names, offset=offset, limit=limit)
        embedder = self.host.config.embedder
        async with self.connections() as connection:
            standings = await Click.standings(connection, me.id)
            past = partial(Click.lifted, connection, me.id, embedder.model, embedder.alike)
            found = await rank(self.host, connection, call, standings, past)
        used = {shown("document", hit.id): hit.used for hit in found.hits if hit.used}
        return Results(**found.model_dump(), used=used)

    async def measured(self, me: Annotated[Me, Depends(who)]) -> Measure:
        """GET /search/measure: how often what search showed the user was what their calls used."""
        async with self.connections() as connection:
            return await Measure.of(connection, me.id)

    async def listed(self, name: str) -> list[Entry]:
        """GET /services/{name}/documents: the service's documents; none for an unknown name."""
        async with (
            self.connections() as connection,
            connection.cursor(row_factory=dict_row) as cursor,
        ):
            await cursor.execute(LISTED, (name,))
            rows = await cursor.fetchall()
        return [Entry.model_validate(row) for row in rows]

    async def one(self, document: str) -> Rendered:
        """GET /documents/{document}: the document's row, by the id search shows."""
        async with (
            self.connections() as connection,
            connection.cursor(row_factory=dict_row) as cursor,
        ):
            await cursor.execute(ONE, (bare(document),))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.MALFORMED_CALL, f"no document {document}")
        return Rendered.model_validate(row)
