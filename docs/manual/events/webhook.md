---
title: "webhook"
description: "Listen to an installed service's events."
---

## Synopsis

```
webhook(service, label, outcome, registration?)
```

## Description

Listen to an installed service's events. Say what each one does: notify the user with a message, run your code on it with the event as JSON in $EVENT, or bring it back to this chat with the context you write, where you handle it. For a service that creates webhooks through its API, pass its create call from its documentation; our address and the signing secret are placed in it on the server and never reach you. Asks the user first.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes | The installed service to listen to, by name. |
| `label` | string | yes | A short name for this webhook, the user's. |
| `outcome` | object | yes | What each event does: notify, action, or agent. |
| `registration` | Registration or null | no | The service's own create-webhook call, from its documentation. Our address and the signing secret are placed in it for you. Leave it out for a service with no such call. |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: yes

## See also

[schedule](schedule.md), [scheduled](scheduled.md), [unschedule](unschedule.md) · [Events](index.md)
