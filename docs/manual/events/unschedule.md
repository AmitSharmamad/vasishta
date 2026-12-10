---
title: "unschedule"
description: "Remove a timer and its past fires; asks the user first."
---

## Synopsis

```
unschedule(id)
```

## Description

Remove a timer and its past fires; asks the user first.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `id` | string | yes |  |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[webhook](webhook.md), [schedule](schedule.md), [scheduled](scheduled.md) · [Events](index.md)
