# ruff: noqa: INP001 -- a script beside its data, not a module of the server
"""Slack loaded from the records beside this script: `check` them, `load` them, `clear` them.

    SLACK_BOT_TOKEN=xoxb-... uv run --project vasishta python dataset/services/slack/load.py load

Each record is the arguments of the call that makes it. Where an argument is an id Slack makes at
load (a channel's id, a message's ts), the record holds our key and the load puts the id in.
"""

import json
import os
import sys
import time
from dataclasses import dataclass
from functools import partial

import httpx
from pydantic import BaseModel, JsonValue
from records import NAME_MAX, ROOT, Channel, File, Message, Slack, faults, read

API = "https://slack.com/api/"
#: Slack takes one message a second in a channel.
PAUSE = 1.0
#: The page size Slack advises for a listing.
PAGE = 200
#: Slackbot is a member that no channel can invite.
SLACKBOT = "USLACKBOT"
TOKEN = "SLACK_BOT_TOKEN"  # noqa: S105 -- the variable's name, not a secret

Answer = dict[str, JsonValue]


class Identified(BaseModel):
    id: str


class Made(BaseModel):
    channel: Identified


class Posted(BaseModel):
    ts: str


class Granted(BaseModel):
    upload_url: str
    file_id: str


class Me(BaseModel):
    user_id: str


class Member(BaseModel):
    id: str
    is_bot: bool = False
    deleted: bool = False


class Next(BaseModel):
    next_cursor: str = ""


class Members(BaseModel):
    members: list[Member]
    response_metadata: Next = Next()


class Found(BaseModel):
    id: str
    name: str


class Channels(BaseModel):
    channels: list[Found]
    response_metadata: Next = Next()


class Paging(BaseModel):
    pages: int = 1


class Files(BaseModel):
    files: list[Identified]
    paging: Paging = Paging()


@dataclass(frozen=True)
class Loaded:
    """What a load knows by our keys: each channel's id, each message's ts, each user's name."""

    channels: dict[str, str]
    stamps: dict[str, str]
    names: dict[str, str]


def say(line: str) -> None:
    sys.stdout.write(line + "\n")
    sys.stdout.flush()


def sign(token: str, request: httpx.Request) -> httpx.Request:
    request.headers["Authorization"] = f"Bearer {token}"
    return request


def call(http: httpx.Client, method: str, **arguments: str | int | bool | None) -> Answer:
    """One Web API call, form encoded. A 429 waits as long as Slack says; a refusal ends the run."""
    sent = {name: value for name, value in arguments.items() if value is not None}
    while True:
        response = http.post(API + method, data=sent)
        if response.status_code != httpx.codes.TOO_MANY_REQUESTS:
            break
        time.sleep(int(response.headers["Retry-After"]))
    response.raise_for_status()
    answer: Answer = response.json()
    if not answer["ok"]:
        message = f"{method} refused: {answer['error']}"
        raise SystemExit(message)
    return answer


def humans(http: httpx.Client) -> str:
    """The workspace's own members, comma separated as an invite takes them; no bot, no Slackbot."""
    found: list[str] = []
    cursor: str | None = None
    while True:
        page = Members.model_validate(call(http, "users.list", limit=PAGE, cursor=cursor))
        found += [
            one.id for one in page.members if not (one.is_bot or one.deleted or one.id == SLACKBOT)
        ]
        cursor = page.response_metadata.next_cursor
        if not cursor:
            return ",".join(found)


def opened(http: httpx.Client, channel: Channel, members: str) -> str:
    """The channel made, described and shared with the workspace's members; its id comes back."""
    made = call(http, "conversations.create", name=channel.name, is_private=channel.is_private)
    made_id = Made.model_validate(made).channel.id
    call(http, "conversations.setTopic", channel=made_id, topic=channel.topic)
    call(http, "conversations.setPurpose", channel=made_id, purpose=channel.purpose)
    call(http, "conversations.invite", channel=made_id, users=members)
    return made_id


def post(http: httpx.Client, loaded: Loaded, message: Message) -> str:
    """The message posted under its user's name, as a reply where it has a parent; its ts."""
    answer = call(
        http,
        "chat.postMessage",
        channel=loaded.channels[message.channel],
        text=message.text,
        username=loaded.names[message.username],
        thread_ts=None if message.thread_ts is None else loaded.stamps[message.thread_ts],
    )
    return Posted.model_validate(answer).ts


def upload(http: httpx.Client, loaded: Loaded, file: File) -> None:
    """The three steps of an upload; the bytes go to Slack's upload address without our token."""
    content = (ROOT / "files" / file.path).read_bytes()
    asked = call(http, "files.getUploadURLExternal", filename=file.filename, length=len(content))
    granted = Granted.model_validate(asked)
    http.request("POST", granted.upload_url, content=content, auth=None).raise_for_status()
    call(
        http,
        "files.completeUploadExternal",
        files=json.dumps([{"id": granted.file_id, "title": file.title}]),
        channel_id=loaded.channels[file.channel_id],
        thread_ts=loaded.stamps[file.thread_ts],
    )


def load(http: httpx.Client, slack: Slack) -> None:
    """Channels, then messages in the file's order, each with its files, then reactions and pins."""
    members = humans(http)
    names = {one.key: one.real_name for one in slack.users}
    channels = {one.key: opened(http, one, members) for one in slack.channels}
    loaded = Loaded(channels=channels, stamps={}, names=names)
    say(f"{len(channels)} channels made")
    for message in slack.messages:
        loaded.stamps[message.key] = post(http, loaded, message)
        for file in slack.files:
            if file.thread_ts == message.key:
                upload(http, loaded, file)
        time.sleep(PAUSE)
    say(f"{len(loaded.stamps)} messages posted, {len(slack.files)} files uploaded")
    for mark in slack.reactions:
        where, stamp = channels[mark.channel], loaded.stamps[mark.timestamp]
        call(http, "reactions.add", channel=where, timestamp=stamp, name=mark.name)
    for pin in slack.pins:
        where, stamp = channels[pin.channel], loaded.stamps[pin.timestamp]
        call(http, "pins.add", channel=where, timestamp=stamp)
    say(f"{len(slack.reactions)} reactions added, {len(slack.pins)} messages pinned")


def listed(http: httpx.Client) -> list[Found]:
    """Every channel that is not archived, public and private, that the loader can see."""
    found: list[Found] = []
    cursor: str | None = None
    kinds = "public_channel,private_channel"
    while True:
        answer = call(
            http,
            "conversations.list",
            types=kinds,
            exclude_archived=True,
            limit=PAGE,
            cursor=cursor,
        )
        page = Channels.model_validate(answer)
        found += page.channels
        cursor = page.response_metadata.next_cursor
        if not cursor:
            return found


def uploads(http: httpx.Client, owner: str) -> list[Identified]:
    """Every file the loader itself uploaded."""
    found: list[Identified] = []
    number = 1
    while True:
        page = Files.model_validate(call(http, "files.list", user=owner, count=PAGE, page=number))
        found += page.files
        if number >= page.paging.pages:
            return found
        number += 1


def clear(http: httpx.Client, slack: Slack) -> None:
    """Our channels renamed aside and archived, so their names are free; our files deleted."""
    ours = {one.name for one in slack.channels}
    aside = int(time.time())
    gone = [one for one in listed(http) if one.name in ours]
    for one in gone:
        renamed = f"old-{aside}-{one.name}"[:NAME_MAX]
        call(http, "conversations.rename", channel=one.id, name=renamed)
        call(http, "conversations.archive", channel=one.id)
    owner = Me.model_validate(call(http, "auth.test")).user_id
    files = uploads(http, owner)
    for file in files:
        call(http, "files.delete", file=file.id)
    say(f"{len(gone)} channels archived, {len(files)} files deleted")


COMMANDS = {"load": load, "clear": clear}


def main() -> None:
    command = sys.argv[1]
    slack = read()
    counts = slack.model_dump()
    say(", ".join(f"{len(rows)} {kind}" for kind, rows in counts.items()))
    found = faults(slack)
    for fault in found:
        say(f"fault: {fault}")
    if found:
        message = f"{len(found)} faults; nothing was sent"
        raise SystemExit(message)
    say("no faults")
    if command == "check":
        return
    with httpx.Client(auth=partial(sign, os.environ[TOKEN]), timeout=30) as http:
        COMMANDS[command](http, slack)


if __name__ == "__main__":
    main()
