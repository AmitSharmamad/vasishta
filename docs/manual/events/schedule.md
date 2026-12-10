---
title: "schedule"
description: "Make the clock fire on a cron line, five fields in UTC, under a label the user names; each fire notifies the user with a message, runs your code with the fire as JSON in $EVENT, or comes back to this chat with the context you write."
---

## Synopsis

```
schedule(id?, label, cron, outcome)
```

## Description

Make the clock fire on a cron line, five fields in UTC, under a label the user names; each fire notifies the user with a message, runs your code with the fire as JSON in $EVENT, or comes back to this chat with the context you write. With an id, changes that timer instead. Asks the user first.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `id` | string or null | no | To change a timer: its id. Leave out to make a new one. |
| `label` | string | yes | A short name for this timer, the user's. |
| `cron` | string | yes | When it fires: five fields, minute to weekday, in UTC. |
| `outcome` | object | yes | What each fire does: notify, action, or agent. |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: yes

## See also

[webhook](webhook.md), [scheduled](scheduled.md), [unschedule](unschedule.md) · [Events](index.md)
