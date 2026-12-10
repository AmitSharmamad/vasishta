---
title: "webhook"
description: "Listen to an installed service's events; asks the user first."
---

## Synopsis

```
webhook(service, label, outcome, registration?)
```

## Description

Listen to an installed service's events; asks the user first. For a service that makes webhooks through its API, give its create call as registration: our address and the signing secret are put in it on the server.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes |  |
| `label` | string | yes | The user's name for it. |
| `outcome` | object | yes |  |
| `registration` | Registration or null | no |  |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: yes

## See also

[schedule](schedule.md), [scheduled](scheduled.md), [unschedule](unschedule.md) · [Events](index.md)
