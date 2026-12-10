---
title: "revise"
description: "Change a memory by id: its body, its kind, or whether it is your pinned rule."
---

## Synopsis

```
revise(id, body?, kind?, pinned?)
```

## Description

Change a memory by id: its body, its kind, or whether it is your pinned rule. Only what you give changes.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `id` | string | yes |  |
| `body` | string or null | no |  |
| `kind` | string or null | no |  |
| `pinned` | boolean or null | no | True makes this memory your rule for using memory, shown to you at every turn's first call without the judge; one at most, so pinning this unpins the other. False lets it go. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[remember](remember.md), [recall](recall.md), [forget](forget.md) · [Memory](index.md)
