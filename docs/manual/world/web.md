---
title: "web"
description: "Send a call to the live web through the pinned engine, as its documentation says, naming no service."
---

## Synopsis

```
web(method?, endpoint?, path_params?, query_params?, body?, headers?, pin?, service?)
```

## Description

Send a call to the live web through the pinned engine, as its documentation says, naming no service. With pin, changes the engine instead.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `method` | string or null | no |  |
| `endpoint` | string or null | no | Never a URL. |
| `path_params` | object | no |  |
| `query_params` | object | no |  |
| `body` | object or list of JsonValue or null | no |  |
| `headers` | object | no |  |
| `pin` | boolean | no |  |
| `service` | string or null | no | With pin only. |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [install](install.md), [update](update.md), [uninstall](uninstall.md), [rest](rest.md), [grpc](grpc.md), [graphql](graphql.md) · [World](index.md)
