---
title: "revise"
description: "Change a memory; only what you give changes."
---

## Synopsis

```
revise(id, body?, kind?, pinned?)
```

## Description

Change a memory; only what you give changes.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `id` | string | yes |  |
| `body` | string or null | no |  |
| `kind` | string or null | no |  |
| `pinned` | boolean or null | no | Your rule for using memory, shown every turn; one at most. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[remember](remember.md), [recall](recall.md), [forget](forget.md) · [Memory](index.md)
