---
title: "grpc"
description: "Call a method of an installed gRPC service by name: one whose document says tool grpc."
---

## Synopsis

```
grpc(service, method, message?, headers?)
```

## Description

Call a method of an installed gRPC service by name: one whose document says tool grpc. Write the message as JSON, as the contract shapes it: a name under types stands for that type's fields, and a name ending in ? may be left out. Returns status, reason, elapsed_ms, headers and body, a list of replies where the contract says many; a field left at its zero value is not in the body. Long bytes and an oversized body are kept as files. Hosts are bound and credentials attached on the server; never send either.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes | The installed service to call, by name. |
| `method` | string | yes | The method as its document names it: 'package.Service/Method'. |
| `message` | object or list of object | no | The message as the contract shapes it, as JSON: an enum by its name, a timestamp as '2026-01-31T10:00:00Z', bytes as base64. A list of messages, in order, only where the contract shows a list. |
| `headers` | object | no | Extra metadata; a name passes only when the service allows it. Credentials are attached on the server. |

## Behaviour

- Asks the user first: by the call
- Reads: never
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[rest](rest.md), [graphql](graphql.md) · [Calling](index.md)
