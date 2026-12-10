---
title: "new"
description: "Move the work to a new chat; this one ends and stays whole."
---

## Synopsis

```
new(brief, pointers?)
```

## Description

Move the work to a new chat; this one ends and stays whole.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `brief` | string | yes | The task, where it stands, what is decided. |
| `pointers` | list of string | no |  |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[fork](fork.md), [join](join.md), [stop](stop.md), [tell](tell.md), [ps](ps.md) · [Chats](index.md)
