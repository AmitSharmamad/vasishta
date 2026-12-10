---
title: "fetch"
description: "Read operations in full by the keys search gave, each under the document# you cite."
---

## Synopsis

```
fetch(service, keys)
```

## Description

Read operations in full by the keys search gave, each under the document# you cite.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes |  |
| `keys` | list of string | yes |  |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[search](search.md), [install](install.md), [update](update.md), [uninstall](uninstall.md), [rest](rest.md), [grpc](grpc.md), [graphql](graphql.md), [web](web.md) · [World](index.md)
