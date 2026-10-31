"""The tools, called by the user: each one's shape listed, and one run as the graph runs it."""

# A call its tool confirms is held, as a chat holds it, until the user decides it.

import json
import secrets
from dataclasses import dataclass, field
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from vasishta.agent.http.events import Decision
from vasishta.agent.http.users import Me, who
from vasishta.agent.providers.langchain.tools import Tool
from vasishta.agent.tools.signature import SIGNATURES, Signature, malformed
from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refusal, Refused

#: Every tool by its name, as the model knows it.
BY_NAME = {one.name: one for one in SIGNATURES}
#: The field the route fills itself on a world tool's call: an app's call rests on the
#: user's own click, not on anything in a chat, so its citations are [] and it never sends them.
CITATIONS = "citations"


def shown(one: Signature) -> dict[str, object]:
    """A tool's shape as an app writes it: the JSON Schema of its call, without the citations."""
    schema = one.shape.model_json_schema()
    schema["properties"].pop(CITATIONS, None)
    schema["required"] = [field for field in schema.get("required", []) if field != CITATIONS]
    return schema


#: A held call's id: twelve hex characters, as the agent's other short ids.
HELD_BYTES = 6


@dataclass(frozen=True)
class Tools:
    host: Host
    connections: Connections
    #: Calls waiting on a user, by id: whose, the tool's name and the call as it was given.
    held: dict[str, tuple[UUID, str, dict[str, object]]] = field(default_factory=dict)

    def routes(self) -> APIRouter:
        """The tools, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/tools", self.listed, methods=["GET"])
        route("/tools/{name}", self.call, methods=["POST"])
        route("/tools/pending/{held_id}", self.decide, methods=["POST"])
        return router

    async def listed(self) -> list[dict[str, object]]:
        """GET /tools: each tool's name, what it does, and the shape of its call."""
        return [
            {"name": one.name, "description": one.description, "shape": shown(one)}
            for one in SIGNATURES
        ]

    async def call(
        self,
        name: str,
        fields: Annotated[dict[str, object], Body()],
        me: Annotated[Me, Depends(who)],
    ) -> JSONResponse:
        """POST /tools/{name}: the body is the tool's call; the answer is what the model reads."""
        signature = BY_NAME.get(name)
        if signature is None:
            raise Refused(Refusal.UNKNOWN_SERVICE, f"no tool is named {name}")
        given = {**fields, CITATIONS: []} if signature.traits is not None else fields
        try:
            asked = signature.split(given)
        except ValidationError as error:
            return JSONResponse(json.loads(malformed(error)), status_code=422)
        traits = signature.traits
        if traits is not None and traits.confirms is not None and traits.confirms(asked.call):
            held_id = secrets.token_hex(HELD_BYTES)
            self.held[held_id] = (me.id, name, given)
            pending = {"pending": held_id, "tool": name, "reason": asked.reason}
            return JSONResponse({**pending, "call": asked.call.model_dump(mode="json")}, 202)
        return await self.run(name, given, me.id)

    async def decide(
        self, held_id: str, decision: Decision, me: Annotated[Me, Depends(who)]
    ) -> JSONResponse:
        """POST /tools/pending/{held_id}: the held call runs on approve, dropped on reject."""
        held = self.held.get(held_id)
        if held is None or held[0] != me.id:
            raise HTTPException(404, f"no call is waiting as {held_id}")
        del self.held[held_id]
        _, name, given = held
        if not decision.approve:
            return JSONResponse({"rejected": held_id, "tool": name})
        return await self.run(name, given, me.id)

    async def run(self, name: str, given: dict[str, object], user_id: UUID) -> JSONResponse:
        """One call as the graph runs it; no model's, so its answer comes back whole."""
        called = Tool(self.host, self.connections, BY_NAME[name], offload=False, user_id=user_id)
        text, _ = await called.invoke(**given)
        return JSONResponse(json.loads(text))
