"""The user's page on memories: listed, removed, and a missing one refused."""

from tests.conftest import Connection, Shop
from tests.world.fakes import (
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    signed_in,
    vector,
)
from vasishta.agent.http.server import application
from vasishta.agent.http.users import USER
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import shown
from vasishta.world.security.encryption import Encryption


async def test_memories_are_listed_and_removed(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    host = host_for(shop.app, encryption, Outcomes())
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=[]), kept)
    app = application(host, connections, graph)
    client = await signed_in(app)
    memory = await Memory.write(connection, USER, "fact", "ships on Mondays", vector("mondays"))
    listed = (await client.get("/memories")).json()
    assert [m["body"] for m in listed] == ["ships on Mondays"]
    assert "vector" not in listed[0]
    removed = await client.delete(f"/memories/{memory.id}")
    assert removed.json() == {"id": shown("memory", memory.id)}
    assert (await client.get("/memories")).json() == []
    again = await client.delete(f"/memories/{memory.id}")
    assert again.status_code == 422
    assert again.json()["refusal"] == "malformed_call"
