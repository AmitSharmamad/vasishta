# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""Slack as it stands, read back through its API: what differs from the loaded records, undone."""

import html
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal

import httpx
import load
from pydantic import BaseModel
from records import NAME_MAX, Slack

#: Lines Slack writes into a channel's history itself: a join, a topic or a description set.
OWN = frozenset(
    {
        "channel_join",
        "channel_topic",
        "channel_purpose",
        "channel_name",
        "group_join",
        "group_topic",
        "group_purpose",
        "group_name",
    }
)
KINDS = "public_channel,private_channel"
Kind = Literal["reaction", "pin", "reply", "post", "topic", "channel", "lost"]


class Mark(BaseModel):
    name: str


class Shared(BaseModel):
    title: str = ""


class Line(BaseModel):
    """One message as Slack returns it."""

    ts: str
    text: str = ""
    subtype: str | None = None
    username: str | None = None
    bot_id: str | None = None
    thread_ts: str | None = None
    reply_count: int = 0
    reactions: list[Mark] = []
    pinned_to: list[str] = []
    files: list[Shared] = []


class Topic(BaseModel):
    value: str = ""


class Room(BaseModel):
    """One channel as Slack lists it."""

    id: str
    name: str
    creator: str = ""
    created: int = 0
    is_member: bool = False
    topic: Topic = Topic()


class Page(BaseModel):
    messages: list[Line] = []
    channels: list[Room] = []
    response_metadata: load.Next = load.Next()


class Me(BaseModel):
    user_id: str
    bot_id: str


@dataclass(frozen=True)
class Found:
    """One difference from the loaded records, with what undoing it needs."""

    kind: Kind
    channel: str
    #: The loaded message it sits on or answers, by our key.
    message: str | None = None
    #: A reaction's name, or a new channel's.
    name: str = ""
    #: A new message's text, a changed topic, or what of the loaded records is gone.
    text: str = ""
    room: str = ""
    ts: str = ""


@dataclass(frozen=True)
class Stood:
    """Slack read back: channel ids and message stamps by our keys, and what differs."""

    channels: dict[str, str] = field(default_factory=dict)
    stamps: dict[str, str] = field(default_factory=dict)
    found: list[Found] = field(default_factory=list)


@dataclass(frozen=True)
class Index:
    """The loaded records by what Slack shows of them."""

    lines: dict[tuple[str, str, str], str]
    reactions: dict[str, frozenset[str]]
    pins: frozenset[str]
    files: frozenset[tuple[str, str]]
    topics: dict[str, str]


def index(slack: Slack) -> Index:
    names = {one.key: one.real_name for one in slack.users}
    reactions: dict[str, frozenset[str]] = {}
    for mark in slack.reactions:
        reactions[mark.timestamp] = reactions.get(mark.timestamp, frozenset()) | {mark.name}
    return Index(
        lines={(m.channel, names[m.username], m.text): m.key for m in slack.messages},
        reactions=reactions,
        pins=frozenset(one.timestamp for one in slack.pins),
        files=frozenset((one.thread_ts, one.title) for one in slack.files),
        topics={one.name: one.topic for one in slack.channels},
    )


def paged(http: httpx.Client, method: str, **arguments: str | bool) -> list[Page]:
    """Every page of a listing that Slack pages by cursor."""
    pages: list[Page] = []
    cursor: str | None = None
    while True:
        answer = load.call(http, method, cursor=cursor, limit=load.PAGE, **arguments)
        pages.append(Page.model_validate(answer))
        cursor = pages[-1].response_metadata.next_cursor
        if not cursor:
            return pages


def said(http: httpx.Client, room: str) -> list[Line]:
    """A channel's messages, oldest first, each one followed by its replies."""
    history = paged(http, "conversations.history", channel=room)
    lines: list[Line] = []
    for root in reversed([one for page in history for one in page.messages]):
        lines.append(root)
        if root.reply_count:
            under = paged(http, "conversations.replies", channel=room, ts=root.ts)
            lines += [one for page in under for one in page.messages][1:]
    return lines


def marked(room: Room, line: Line, key: str, wanted: Index) -> list[Found]:
    """A loaded message's reactions and pin against the records."""
    have = {one.name for one in line.reactions}
    want = wanted.reactions.get(key, frozenset())
    here = {"channel": room.name, "message": key, "room": room.id, "ts": line.ts}
    found = [Found("reaction", name=name, **here) for name in sorted(have - want)]
    found += [
        Found("lost", text=f"reaction {name} is gone", **here) for name in sorted(want - have)
    ]
    pinned = room.id in line.pinned_to
    if pinned and key not in wanted.pins:
        found.append(Found("pin", **here))
    if not pinned and key in wanted.pins:
        found.append(Found("lost", text="its pin is gone", **here))
    return found


def loaded(room: Room, lines: list[Line], wanted: Index, stamps: dict[str, str]) -> list[Found]:
    """One of our channels against its records: what was added, and each message's marks."""
    found: list[Found] = []
    keys: dict[str, str] = {}
    for line in lines:
        if line.subtype in OWN:
            continue
        text = html.unescape(line.text)
        key = wanted.lines.get((room.name, line.username or "", text))
        parent = keys.get(line.thread_ts or "")
        if key is not None:
            keys[line.ts] = key
            stamps[key] = line.ts
            found += marked(room, line, key, wanted)
        elif not (line.files and (parent or "", line.files[0].title) in wanted.files):
            kind: Kind = "reply" if line.thread_ts and line.thread_ts != line.ts else "post"
            found.append(Found(kind, room.name, parent, text=text, room=room.id, ts=line.ts))
    if html.unescape(room.topic.value) != wanted.topics[room.name]:
        found.append(Found("topic", room.name, text=room.topic.value, room=room.id))
    return found


def foreign(room: Room, lines: list[Line], me: Me, since: float) -> list[Found]:
    """A channel the dataset did not load: what we made or wrote in it after the load began."""
    made = room.creator == me.user_id and room.created > since
    found = [Found("channel", room.name, name=room.name, room=room.id)] if made else []
    for line in lines:
        if line.bot_id == me.bot_id and line.subtype not in OWN and float(line.ts) > since:
            kind: Kind = "reply" if line.thread_ts and line.thread_ts != line.ts else "post"
            text = html.unescape(line.text)
            found.append(Found(kind, room.name, text=text, room=room.id, ts=line.ts))
    return found


def gone(slack: Slack, stamps: dict[str, str]) -> list[Found]:
    """Each loaded message Slack no longer shows as it was written."""
    return [
        Found("lost", one.channel, one.key, text=f"message {one.key} is gone or changed")
        for one in slack.messages
        if one.key not in stamps
    ]


def stood(http: httpx.Client, slack: Slack) -> Stood:
    """Every channel the loader is in, read back and compared with the records."""
    me = Me.model_validate(load.call(http, "auth.test"))
    wanted = index(slack)
    listed = paged(http, "conversations.list", types=KINDS, exclude_archived=True)
    result = Stood()
    rooms = [one for page in listed for one in page.channels if one.is_member]
    for room in rooms:
        if room.name in wanted.topics:
            result.channels[room.name] = room.id
            result.found.extend(loaded(room, said(http, room.id), wanted, result.stamps))
    #: When the load began: what this workspace held before then is not ours to judge or undo.
    since = min((float(stamp) for stamp in result.stamps.values()), default=0.0)
    for room in rooms:
        if room.name not in wanted.topics:
            result.found.extend(foreign(room, said(http, room.id), me, since))
    result.found.extend(gone(slack, result.stamps))
    return result


def unreacted(http: httpx.Client, one: Found, slack: Slack) -> None:
    del slack
    load.call(http, "reactions.remove", channel=one.room, timestamp=one.ts, name=one.name)


def unpinned(http: httpx.Client, one: Found, slack: Slack) -> None:
    del slack
    load.call(http, "pins.remove", channel=one.room, timestamp=one.ts)


def unsaid(http: httpx.Client, one: Found, slack: Slack) -> None:
    del slack
    load.call(http, "chat.delete", channel=one.room, ts=one.ts)


def retitled(http: httpx.Client, one: Found, slack: Slack) -> None:
    topic = next(each.topic for each in slack.channels if each.name == one.channel)
    load.call(http, "conversations.setTopic", channel=one.room, topic=topic)


def closed(http: httpx.Client, one: Found, slack: Slack) -> None:
    del slack
    aside = f"old-{int(time.time())}-{one.name}"[:NAME_MAX]
    load.call(http, "conversations.rename", channel=one.room, name=aside)
    load.call(http, "conversations.archive", channel=one.room)


Undo = Callable[[httpx.Client, Found, Slack], None]
#: How each kind of difference is put back; what was lost has no way back but a new load.
UNDO: dict[Kind, Undo] = {
    "reaction": unreacted,
    "pin": unpinned,
    "reply": unsaid,
    "post": unsaid,
    "topic": retitled,
    "channel": closed,
}


def undone(http: httpx.Client, slack: Slack, found: list[Found]) -> list[str]:
    """Each difference put back, a new channel last; what cannot be put back comes back named."""
    left: list[str] = []
    for one in sorted(found, key=lambda each: each.kind == "channel"):
        if one.kind in UNDO:
            UNDO[one.kind](http, one, slack)
        else:
            left.append(f"{one.message}: {one.text}")
    return left
