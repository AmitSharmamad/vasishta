---
title: "scheduled"
description: "Your timers nearest a query, or all of them with none."
---

## Synopsis

```
scheduled(query?, count?)
```

## Description

Your timers nearest a query, or all of them with none.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `query` | string or null | no |  |
| `count` | integer | no |  |

## Behaviour

- Asks the user first: by the call
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[webhook](webhook.md), [schedule](schedule.md), [unschedule](unschedule.md) · [Events](index.md)
