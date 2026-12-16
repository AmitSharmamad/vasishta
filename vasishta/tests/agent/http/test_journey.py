"""The link between two chats, read from the first message of the one that names the other."""

from datetime import UTC, datetime

from vasishta.agent.http.events import ChatRow
from vasishta.agent.http.journey import CONTINUED, Link, named

BEFORE, LATER = "a1b2c3d4e5f6", "0a1b2c3d4e5f"
IDS = {BEFORE: BEFORE, LATER: LATER}


def row(name: str) -> ChatRow:
    now = datetime.now(UTC)
    return ChatRow(id=LATER, name=name, started=now, at=now)


def test_a_chat_is_linked_to_the_one_its_first_message_names() -> None:
    carried = named(row(f"{CONTINUED}#{BEFORE}."), IDS)
    assert carried == Link(source=BEFORE, target=LATER, kind="continued")
    mentioned = named(row(f"what did chat#{BEFORE}, say?"), IDS)
    assert mentioned == Link(source=BEFORE, target=LATER, kind="mentioned")
    assert named(row(f"this is chat#{LATER}"), IDS) is None
    assert named(row("hello"), IDS) is None
