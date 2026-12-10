---
title: "graphql"
description: "Call an installed GraphQL service by name: one whose document says tool graphql."
---

## Synopsis

```
graphql(service, query, variables?, headers?)
```

## Description

Call an installed GraphQL service by name: one whose document says tool graphql. Write the query from the contract: a name under types stands for that type's fields, and a type not spelled there is read with fetch, by the key 'type Name'. Ask only for the fields you need. Returns status, reason, elapsed_ms, headers, data and errors; a call can fail under status 200, so read errors. An oversized answer is kept as a file. Hosts are bound and credentials attached on the server; never send either.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes | The installed service to call, by name. |
| `query` | string | yes | One query or mutation in GraphQL, with one top-level field, the one its document names, and the fields you want back. Values go in variables: 'query($id: ID!) { issue(id: $id) { title } }'. |
| `variables` | object | no | One value per variable the query declares, as JSON. |
| `headers` | object | no | Extra headers; a name passes only when the service allows it. Credentials are attached on the server. |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[rest](rest.md), [grpc](grpc.md) · [Calling](index.md)
