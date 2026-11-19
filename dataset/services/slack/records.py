# ruff: noqa: INP001 -- a script beside its data, not a module of the server
"""Slack's records as its Web API takes them: read from the files beside this one, then checked."""

import string
from pathlib import Path

from pydantic import BaseModel, ConfigDict, ValidationError

HERE = Path(__file__).parent
#: The dataset's root: the company and the documents lie beside `services/`.
ROOT = HERE.parent.parent
#: What Slack allows in a channel's name, and its longest name.
NAMED = frozenset(string.ascii_lowercase + string.digits + "-_")
NAME_MAX = 80
#: Slack refuses a topic or a purpose longer than this.
TOPIC_MAX = 250
#: Slack asks that a message's text stay within this.
TEXT_MAX = 4000


class Record(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class Person(Record):
    """One line of company/people.jsonl."""

    key: str
    name: str
    email: str
    title: str
    team: str
    manager: str | None
    location: str
    tz: str
    started: str


class Channel(Record):
    """conversations.create, then conversations.setTopic and conversations.setPurpose."""

    key: str
    name: str
    is_private: bool
    topic: str
    purpose: str


class Profile(Record):
    display_name: str
    title: str
    email: str


class User(Record):
    """Slack's own user object. No call makes one, so a message carries the user's real_name."""

    key: str
    name: str
    real_name: str
    tz: str
    profile: Profile


class Message(Record):
    """chat.postMessage. `channel`, `username` and `thread_ts` hold our keys."""

    key: str
    channel: str
    username: str
    text: str
    thread_ts: str | None = None


class Reaction(Record):
    """reactions.add. `channel` holds a channel's key and `timestamp` a message's."""

    channel: str
    timestamp: str
    name: str


class Pin(Record):
    """pins.add. `channel` holds a channel's key and `timestamp` a message's."""

    channel: str
    timestamp: str


class File(Record):
    """files.getUploadURLExternal, the upload, then files.completeUploadExternal.

    `path` is the document under files/. `channel_id` and `thread_ts` hold our keys. Slack shows a
    document as the loader's whatever name is sent, so the message above it says whose it is.
    """

    path: str
    filename: str
    title: str
    channel_id: str
    thread_ts: str


class Slack(Record):
    people: tuple[Person, ...]
    channels: tuple[Channel, ...]
    users: tuple[User, ...]
    messages: tuple[Message, ...]
    reactions: tuple[Reaction, ...]
    pins: tuple[Pin, ...]
    files: tuple[File, ...]


def lines[Row: Record](path: Path, model: type[Row]) -> tuple[Row, ...]:
    """Every line of a file as its record; a line that does not fit says where it is."""
    rows: list[Row] = []
    for number, line in enumerate(path.read_text().splitlines(), start=1):
        try:
            rows.append(model.model_validate_json(line))
        except ValidationError as error:
            message = f"{path.name}:{number}: {error}"
            raise ValueError(message) from error
    return tuple(rows)


def read() -> Slack:
    return Slack(
        people=lines(ROOT / "company" / "people.jsonl", Person),
        channels=lines(HERE / "channels.jsonl", Channel),
        users=lines(HERE / "users.jsonl", User),
        messages=lines(HERE / "messages.jsonl", Message),
        reactions=lines(HERE / "reactions.jsonl", Reaction),
        pins=lines(HERE / "pins.jsonl", Pin),
        files=lines(HERE / "files.jsonl", File),
    )


def repeated(kind: str, keys: list[str]) -> list[str]:
    """A fault for every key that appears a second time."""
    seen: set[str] = set()
    faults: list[str] = []
    for key in keys:
        if key in seen:
            faults.append(f"{kind} {key} appears twice")
        seen.add(key)
    return faults


def named(slack: Slack) -> list[str]:
    """Channels: one key and one name each, a name Slack takes, a topic and purpose that fit."""
    faults = repeated("channel", [one.key for one in slack.channels])
    faults += repeated("channel name", [one.name for one in slack.channels])
    for one in slack.channels:
        if not one.name or len(one.name) > NAME_MAX or not set(one.name) <= NAMED:
            allowed = f"lowercase letters, digits, - and _, {NAME_MAX} at most"
            faults.append(f"channel {one.key}: its name must be {allowed}")
        if max(len(one.topic), len(one.purpose)) > TOPIC_MAX:
            faults.append(f"channel {one.key}: topic and purpose are {TOPIC_MAX} at most")
    return faults


def employed(slack: Slack) -> list[str]:
    """Users: each is one of the company's people, and says the same as that line does."""
    people = {one.key: one for one in slack.people}
    faults = repeated("user", [one.key for one in slack.users])
    for one in slack.users:
        person = people.get(one.key)
        if person is None:
            faults.append(f"user {one.key} is not in company/people.jsonl")
            continue
        here = (one.real_name, one.tz, one.profile.title, one.profile.email)
        if here != (person.name, person.tz, person.title, person.email):
            faults.append(f"user {one.key} differs from the same key in company/people.jsonl")
    return faults


def placed(slack: Slack) -> list[str]:
    """Messages: one key each, in a channel that exists, by a user that exists, with a text."""
    channels = {one.key for one in slack.channels}
    users = {one.key for one in slack.users}
    faults = repeated("message", [one.key for one in slack.messages])
    for one in slack.messages:
        if one.channel not in channels:
            faults.append(f"message {one.key}: no channel {one.channel}")
        if one.username not in users:
            faults.append(f"message {one.key}: no user {one.username}")
        if not one.text or len(one.text) > TEXT_MAX:
            faults.append(f"message {one.key}: a text of 1 to {TEXT_MAX} characters")
    return faults


def replied(slack: Slack) -> list[str]:
    """Replies: each answers an earlier message of its own channel that is not itself a reply."""
    roots: dict[str, str] = {}
    faults: list[str] = []
    for one in slack.messages:
        if one.thread_ts is None:
            roots[one.key] = one.channel
        elif roots.get(one.thread_ts) != one.channel:
            wanted = "an earlier message of the same channel that is not itself a reply"
            faults.append(f"message {one.key}: thread_ts {one.thread_ts} is not {wanted}")
    return faults


def marked(slack: Slack) -> list[str]:
    """Reactions and pins: each on a message of the channel it names, and none given twice."""
    channel = {one.key: one.channel for one in slack.messages}
    faults = repeated("reaction", [f"{one.name} on {one.timestamp}" for one in slack.reactions])
    faults += repeated("pin on", [one.timestamp for one in slack.pins])
    for kind, rows in (("reaction", slack.reactions), ("pin", slack.pins)):
        for one in rows:
            if channel.get(one.timestamp) != one.channel:
                faults.append(f"{kind} on {one.timestamp}: no such message in {one.channel}")
    for one in slack.reactions:
        if not one.name or one.name.startswith(":") or one.name.endswith(":"):
            faults.append(f"reaction on {one.timestamp}: a name without its colons")
    return faults


def attached(slack: Slack) -> list[str]:
    """Files: a document that exists, under a message of the channel it names."""
    roots = {one.key: one.channel for one in slack.messages if one.thread_ts is None}
    faults: list[str] = []
    for one in slack.files:
        document = ROOT / "files" / one.path
        if not document.is_file() or document.stat().st_size == 0:
            faults.append(f"file {one.path}: no such document under files/")
        if roots.get(one.thread_ts) != one.channel_id:
            wanted = f"a message of {one.channel_id} that is not a reply"
            faults.append(f"file {one.path}: thread_ts {one.thread_ts} is not {wanted}")
    return faults


def faults(slack: Slack) -> list[str]:
    """Every discrepancy between the records; none means the load can run."""
    checks = (named, employed, placed, replied, marked, attached)
    return [fault for check in checks for fault in check(slack)]
