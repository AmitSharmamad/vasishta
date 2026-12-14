---
title: "search"
description: "Search the installed services' documents by meaning."
---

## Synopsis

```
search(query, services?, offset?, limit?, kind?)
```

## Description

Search the installed services' documents by meaning. A word that names a service scopes the search to it; a service name alone lists its operations. Quotes, -word and OR make it literal. kind app finds the installed apps instead, each with its service.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `query` | string | yes |  |
| `services` | list of string | no | None means every one. |
| `offset` | integer | no |  |
| `limit` | integer | no |  |
| `kind` | string | no | document: the services' operations, to call. app: the installed apps, to work on the screen, only when the user asks for the screen or no service fits. |

## Behaviour

- Asks the user first: never
- Reads: by the call
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[fetch](fetch.md), [install](install.md), [update](update.md), [uninstall](uninstall.md), [rest](rest.md), [grpc](grpc.md), [graphql](graphql.md), [web](web.md) · [World](index.md)
