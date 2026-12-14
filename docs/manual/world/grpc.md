---
title: "grpc"
description: "Send a gRPC call to an installed service, as its contract says: a name under types stands for that type's fields, and a name ending in ? may be left out."
---

## Synopsis

```
grpc(service, method, message?, headers?)
```

## Description

Send a gRPC call to an installed service, as its contract says: a name under types stands for that type's fields, and a name ending in ? may be left out. A field at its zero value is missing from the reply.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes |  |
| `method` | string | yes | 'package.Service/Method'. |
| `message` | object or list of object | no | An enum by its name, a timestamp as '2026-01-31T10:00:00Z', bytes as base64. A list, in order, only where the contract shows one. |
| `headers` | object | no | A name passes only where the service allows it. |

## Behaviour

- Asks the user first: when a document it cites asks first
- Reads: never
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [install](install.md), [update](update.md), [uninstall](uninstall.md), [rest](rest.md), [graphql](graphql.md), [web](web.md) · [World](index.md)
