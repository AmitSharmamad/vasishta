---
title: "graphql"
description: "Send a GraphQL query or mutation to an installed service, as its contract says: a name under types stands for that type's fields, and a type not spelled there is read with fetch, key 'type Name'."
---

## Synopsis

```
graphql(service, query, variables?, headers?)
```

## Description

Send a GraphQL query or mutation to an installed service, as its contract says: a name under types stands for that type's fields, and a type not spelled there is read with fetch, key 'type Name'. A call can fail under status 200: read errors.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes |  |
| `query` | string | yes | One top-level field, the one the document names; values go in variables. |
| `variables` | object | no |  |
| `headers` | object | no | A name passes only where the service allows it. |

## Behaviour

- Asks the user first: when a document it cites asks first
- Reads: by the call
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [install](install.md), [update](update.md), [uninstall](uninstall.md), [rest](rest.md), [grpc](grpc.md), [web](web.md) · [World](index.md)
