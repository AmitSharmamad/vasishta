---
title: "remember"
description: "Keep one body across chats, as a fact or a procedure; answers its id."
---

## Synopsis

```
remember(body, kind?)
```

## Description

Keep one body across chats, as a fact or a procedure; answers its id.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `body` | string | yes | The one thing to keep, in the user's words. |
| `kind` | string | no | A fact is data; a procedure is a how-to. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[recall](recall.md), [revise](revise.md), [forget](forget.md) · [Memory](index.md)
