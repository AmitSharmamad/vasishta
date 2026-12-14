---
title: "update"
description: "Replace installed services' documents from new specs, each written to /protocols/<tool>/schema.json."
---

## Synopsis

```
update(specs, tool, dry_run?)
```

## Description

Replace installed services' documents from new specs, each written to /protocols/<tool>/schema.json. Their sign-in, hosts and credentials stay, whatever the spec says.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `specs` | list of Spec | yes |  |
| `tool` | string | yes | The flavour: one of rest, grpc, graphql, cli. |
| `dry_run` | boolean | no |  |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [install](install.md), [uninstall](uninstall.md), [rest](rest.md), [grpc](grpc.md), [graphql](graphql.md), [web](web.md) · [World](index.md)
