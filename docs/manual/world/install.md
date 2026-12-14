---
title: "install"
description: "Install services from specs, one tool a batch, or .agent packages."
---

## Synopsis

```
install(specs?, packages?, tool?, dry_run?)
```

## Description

Install services from specs, one tool a batch, or .agent packages. Before writing a spec, read /protocols/<tool>/schema.json, then write the spec to it with python under $OUT. A package is a zip whose manifest.json names it (name, version, description) and holds a service (a service/ file of config, auth and documents), an app (entry under app/, opens, default_for), or both.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `specs` | list of Spec | no |  |
| `packages` | list of string | no | Their /files paths. |
| `tool` | string or null | no | The flavour: one of rest, grpc, graphql, cli. |
| `dry_run` | boolean | no |  |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [update](update.md), [uninstall](uninstall.md), [rest](rest.md), [grpc](grpc.md), [graphql](graphql.md), [web](web.md) · [World](index.md)
