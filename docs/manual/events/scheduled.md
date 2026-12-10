---
title: "scheduled"
description: "Your timers: those nearest a query in your words, or all of them by label with no query."
---

## Synopsis

```
scheduled(query?, count?)
```

## Description

Your timers: those nearest a query in your words, or all of them by label with no query. Each with its id, label, cron line, outcome and state.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `query` | string or null | no | What you are looking for, in your words; leave out for all. |
| `count` | integer | no |  |

## Behaviour

- Asks the user first: by the call
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[webhook](webhook.md), [schedule](schedule.md), [unschedule](unschedule.md) · [Events](index.md)
