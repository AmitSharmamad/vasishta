---
title: "uninstall"
description: "Remove services and packages with all they brought: documents, sign-in, credentials, webhooks, events, notifications, a package's app."
---

## Synopsis

```
uninstall(names)
```

## Description

Remove services and packages with all they brought: documents, sign-in, credentials, webhooks, events, notifications, a package's app.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `names` | list of string | yes |  |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [install](install.md), [update](update.md), [rest](rest.md), [grpc](grpc.md), [graphql](graphql.md), [web](web.md) · [World](index.md)
