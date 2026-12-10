---
title: "search"
description: "Search the installed services' documents by meaning."
---

## Synopsis

```
search(query, services?, offset?, limit?)
```

## Description

Search the installed services' documents by meaning. A word that names a service scopes the search to it; a service name alone lists its operations. Quotes, -word and OR make it literal.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `query` | string | yes |  |
| `services` | list of string | no | None means every one. |
| `offset` | integer | no |  |
| `limit` | integer | no |  |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[fetch](fetch.md), [install](install.md), [update](update.md), [uninstall](uninstall.md), [rest](rest.md), [grpc](grpc.md), [graphql](graphql.md), [web](web.md) · [World](index.md)
