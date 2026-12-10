"""The tree of forked chats and its rules: who is above and below whom, and what may be done."""

from collections.abc import Collection, Mapping

from vasishta.pointers import shown
from vasishta.world.core.refusals import Refusal, Refused

#: How many forks deep a chat may be: each level runs its own model calls, so a deep tree
#: multiplies the cost of one ask past what a user expects of it.
DEPTH_MOST = 3
#: How many chats one chat may have running at once, for the same reason.
RUNNING_MOST = 8

#: Each chat that forked, with the chats it forked, oldest first.
Children = Mapping[str, list[str]]


def above(children: Children, chat: str) -> list[str]:
    """The chats this one was forked from, its parent first; none for one the user opened."""
    parents = {child: parent for parent, kids in children.items() for child in kids}
    found: list[str] = []
    while chat in parents:
        chat = parents[chat]
        found.append(chat)
    return found


def below(children: Children, chat: str) -> list[str]:
    """Every chat forked from this one, and from those, nearest first."""
    found = list(children.get(chat, []))
    at = 0
    while at < len(found):
        found.extend(children.get(found[at], []))
        at += 1
    return found


def fork(children: Children, running: Collection[str], chat: str) -> None:
    """A chat may fork while it is not too deep and has room for one more running."""
    if len(above(children, chat)) >= DEPTH_MOST:
        message = f"a chat {DEPTH_MOST} forks deep forks no further; do the work here"
        raise Refused(Refusal.NOT_ALLOWED, message)
    if sum(child in running for child in children.get(chat, [])) >= RUNNING_MOST:
        message = f"{RUNNING_MOST} chats forked from this one still run; join or stop one first"
        raise Refused(Refusal.NOT_ALLOWED, message)


def join(children: Children, chat: str, chats: list[str]) -> None:
    """A chat waits on any chat but one it was forked from, which may be waiting on it."""
    for one in chats:
        if one in above(children, chat) or one == chat:
            message = f"{shown('chat', one)} may be waiting on this chat; tell it instead"
            raise Refused(Refusal.NOT_ALLOWED, message)


def stop(children: Children, chat: str, chats: list[str]) -> None:
    """A chat stops only chats forked from it, or from those."""
    for one in chats:
        if one not in below(children, chat):
            message = f"{shown('chat', one)} was not forked from this chat"
            raise Refused(Refusal.NOT_ALLOWED, message)
