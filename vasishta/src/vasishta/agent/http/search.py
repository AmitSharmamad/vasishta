"""The documents as the user reads them: a search across services, one document rendered."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Query
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.host import Connections, Host
from vasishta.kernel.citation.log import Click
from vasishta.pointers import DocumentId, bare, prefixed, shown
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.services.search.call import LIMIT_MOST, Found, SearchCall
from vasishta.world.services.search.search import rank


class Results(Found):
    """The page's search: the ranking as the tool reads it, and per hit how often it was used."""

    #: By hit id: cited calls the judge agreed with and the world did not refuse.
    used: dict[str, int]


#: One document by the id search shows, with its service's name.
ONE = f"""
    SELECT s.name AS service, d.id, d.key, d.searchable, d.content
    FROM world.documents d JOIN world.services s ON s.id = d.service_id
    WHERE {prefixed("d.id")} = %s
"""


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
        """The search and one document, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/search", self.find, methods=["GET"])
        route("/documents/{document}", self.one, methods=["GET"])
        return router

    async def find(
        self,
        q: Annotated[str, Query(min_length=1)],
        services: str = "",
        offset: Annotated[int, Query(ge=0)] = 0,
        limit: Annotated[int, Query(ge=1, le=LIMIT_MOST)] = 5,
    ) -> Results:
        """GET /search?q=&services=a,b&offset=&limit=: the tool's ranking, with each hit's uses."""
        names = [name.strip() for name in services.split(",") if name.strip()]
        call = SearchCall(query=q, services=names, offset=offset, limit=limit)
        async with self.connections() as connection:
            found = await rank(self.host, connection, call)
            uses = await Click.used(connection, [(hit.service, hit.key) for hit in found.hits])
        used = {
            shown("document", hit.id): uses[(hit.service, hit.key)]
            for hit in found.hits
            if (hit.service, hit.key) in uses
        }
        return Results(**found.model_dump(), used=used)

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
