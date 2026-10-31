"""The four memory tools over the host's embedder and the user's rows."""

import pytest

from tests.conftest import Connection
from tests.world.fakes import Embedder, Outcomes, host_for
from vasishta.agent.http.users import USER
from vasishta.agent.tools.kernel import forget, recall, remember, revise
from vasishta.host import Host
from vasishta.kernel.memory.call import ForgetCall, RecallCall, RememberCall, ReviseCall
from vasishta.pointers import shown
from vasishta.world.core.refusals import Refused
from vasishta.world.security.encryption import Encryption


@pytest.fixture
def embedder() -> Embedder:
    return Embedder()


@pytest.fixture
def host(embedder: Embedder, encryption: Encryption) -> Host:
    return host_for(embedder.app, encryption, Outcomes())


async def test_remember_recall_revise_and_forget(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    kept = await remember.remember(
        host, connection, USER, RememberCall(body="the shop ships on Mondays")
    )
    steps = await remember.remember(
        host, connection, USER, RememberCall(body="refund: open the order", kind="procedure")
    )
    assert embedder.seen == [["the shop ships on Mondays"], ["refund: open the order"]]
    found = await recall.recall(host, connection, USER, RecallCall(query="refund: open the order"))
    assert [f.id for f in found] == [steps.id, kept.id]
    assert found[0].model_dump(mode="json")["id"] == shown("memory", found[0].id)
    assert found[0].similarity == pytest.approx(1.0)
    assert (found[0].shown, found[0].used) == (0, 0)
    facts = RecallCall(query="refund: open the order", kind="fact")
    assert [f.id for f in await recall.recall(host, connection, USER, facts)] == [kept.id]
    revised = await revise.revise(host, connection, USER, ReviseCall(id=kept.id, kind="procedure"))
    assert revised.kind == "procedure"
    assert embedder.seen[-1] == ["refund: open the order"]  # the body did not change: no new vector
    revised = await revise.revise(host, connection, USER, ReviseCall(id=kept.id, body="Tuesdays"))
    assert revised.body == "Tuesdays"
    assert embedder.seen[-1] == ["Tuesdays"]
    gone = await forget.forget(host, connection, USER, ForgetCall(id=kept.id))
    assert gone.id == kept.id
    with pytest.raises(Refused, match="no memory"):
        await forget.forget(host, connection, USER, ForgetCall(id=kept.id))
