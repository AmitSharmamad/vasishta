---
title: "fetch"
description: "Read operations of one installed service in full, by the keys search returned: the call shape with every parameter and its type, each under its document#id, the pointer you cite when you call it."
---

## Synopsis

```
fetch(service, keys)
```

## Description

Read operations of one installed service in full, by the keys search returned: the call shape with every parameter and its type, each under its document#id, the pointer you cite when you call it.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes | The installed service, by name. |
| `keys` | list of string | yes | Keys from hits. |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[search](search.md), [install](install.md), [update](update.md), [uninstall](uninstall.md) · [Services](index.md)
