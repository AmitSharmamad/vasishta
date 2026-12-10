---
title: "schedule"
description: "Fire on a cron line; asks the user first."
---

## Synopsis

```
schedule(id?, label, cron, outcome)
```

## Description

Fire on a cron line; asks the user first. With id, changes that timer.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `id` | string or null | no |  |
| `label` | string | yes | The user's name for it. |
| `cron` | string | yes | Five fields, minute to weekday, in UTC. |
| `outcome` | object | yes |  |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: yes

## See also

[webhook](webhook.md), [scheduled](scheduled.md), [unschedule](unschedule.md) · [Events](index.md)
