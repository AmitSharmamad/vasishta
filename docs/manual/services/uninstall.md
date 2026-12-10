---
title: "uninstall"
description: "Uninstall services and packages by name, every one of a batch in one call."
---

## Synopsis

```
uninstall(names)
```

## Description

Uninstall services and packages by name, every one of a batch in one call. Their documents, auth rows, credentials, webhooks, events, notifications and a package's app go with them. Asks the user once for the batch. The reply is a row per name: removed, or refused with the reason.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `names` | list of string | yes | The services to uninstall; one is a list of one. |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [install](install.md), [update](update.md) · [Services](index.md)
