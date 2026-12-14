---
title: "rest"
description: "Send a REST call to an installed service, as its contract says."
---

## Synopsis

```
rest(service, method, endpoint, path_params?, query_params?, body?, headers?)
```

## Description

Send a REST call to an installed service, as its contract says.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes |  |
| `method` | string | yes |  |
| `endpoint` | string | yes | Placeholders kept: '/users/{id}'. Never a URL. |
| `path_params` | object | no |  |
| `query_params` | object | no |  |
| `body` | object or list of JsonValue or null | no | Sent as Content-Type says: JSON by default, form fields, or multipart text parts. |
| `headers` | object | no | Content-Type always passes; another name only where the service allows it. |

## Behaviour

- Asks the user first: when a document it cites asks first
- Reads: by the call
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [install](install.md), [update](update.md), [uninstall](uninstall.md), [grpc](grpc.md), [graphql](graphql.md), [web](web.md) · [World](index.md)
