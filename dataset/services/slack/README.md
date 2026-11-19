# Slack

The made-up company's Slack: 12 channels, 64 users, 265 messages in threads, 24 reactions, 12 pins and 5 uploaded documents. A script loads it into a real Slack workspace through Slack's own Web API.

## The files

Each line is one record, and its fields are the arguments of the call that makes it.

| File | Call | Fields |
|---|---|---|
| `channels.jsonl` | `conversations.create`, then `conversations.setTopic` and `conversations.setPurpose` | `name`, `is_private`, `topic`, `purpose` |
| `users.jsonl` | none, see below | Slack's user object: `name`, `real_name`, `tz`, `profile` |
| `messages.jsonl` | `chat.postMessage` | `channel`, `username`, `text`, `thread_ts` |
| `reactions.jsonl` | `reactions.add` | `channel`, `timestamp`, `name` |
| `pins.jsonl` | `pins.add` | `channel`, `timestamp` |
| `files.jsonl` | `files.getUploadURLExternal`, the upload, `files.completeUploadExternal` | `filename`, `title`, `channel_id`, `thread_ts`, and `path` under `dataset/files/` |

## How records point at each other

Slack makes a channel's id and a message's `ts` at load, so no file can hold them. A record holds our own `key` instead, under the argument's own name, and the load puts the id in:

- `channel` and `channel_id` hold a channel's `key`.
- `thread_ts` and `timestamp` hold a message's `key`.
- `username` holds a user's `key`. The load sends that user's `real_name`.
- A user's `key` is the same person's `key` in `company/people.jsonl`.

`check` proves all of it before anything is sent: every key exists and is unique, a reply answers an earlier message of its own channel that is not itself a reply, a reaction or a pin sits on a message of the channel it names, a file's document exists, and every user says the same as the company's line for that person.

## What Slack does not let a script set

- **Members.** No call makes a member, so the 64 users are names on messages. A loaded message comes back with `subtype: bot_message` and its author in `username`. `users.list` shows only the workspace's real members.
- **Dates.** Every message is dated when it is loaded. The order of `messages.jsonl` is the order in Slack. Where a date matters, the text says it.
- **Who reacted, pinned or uploaded.** Every reaction, pin and document is the loader's. Slack keeps no name on an upload, so a document hangs under the message of the user who shares it.

Two things a live check on 19 November 2026 showed:

- Without the `chat:write.customize` permission Slack takes the message and drops `username` without a word, so every message would be the loader's own. The load needs every permission in `app.yaml`.
- A channel's history does not start with our first message. Slack writes its own lines first: the loader joined, the topic was set, the description was set, each member joined.

## Set up the workspace once

1. Create a free Slack workspace with an account made for this.
2. At `api.slack.com/apps` choose Create New App, then From a manifest, and paste `app.yaml`.
3. Install the app to the workspace.
4. On the app's OAuth & Permissions page, copy the bot token. It starts with `xoxb-`.

## Run

From the repo's root, with the token in the shell and never in a file:

```bash
uv run --project vasishta python dataset/services/slack/load.py check
```

```bash
SLACK_BOT_TOKEN=xoxb-... uv run --project vasishta python dataset/services/slack/load.py load
```

```bash
SLACK_BOT_TOKEN=xoxb-... uv run --project vasishta python dataset/services/slack/load.py clear
```

- `check` reads every file and sends nothing.
- `load` makes the channels, shares each with the workspace's own members, posts the messages one a second (about five minutes), uploads each document under its message, then adds the reactions and pins.
- `clear` renames each of our channels aside and archives it, so the names are free for the next load, and deletes the documents the loader uploaded. Slack has no call that deletes a channel.

A load that stops halfway is followed by `clear`, then `load` again.

## Limits of a free workspace

- Messages and files older than 90 days are hidden, so load again before a run.
- At most 10 apps.
