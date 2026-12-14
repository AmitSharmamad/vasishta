---
title: "fork"
description: "Run part of the task in a chat beside this one, in a window of its own; answers with its answer."
---

## Synopsis

```
fork(task, pointers?, wait?)
```

## Description

Run part of the task in a chat beside this one, in a window of its own; answers with its answer. For work of several calls whose steps this chat will not need again.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `task` | string | yes | What it does and what it answers with, complete on its own: it sees nothing of this chat but this and the pointers. |
| `pointers` | list of string | no | The results of this chat it needs; it reads them by pointer. |
| `wait` | boolean | no |  |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[new](new.md), [join](join.md), [stop](stop.md), [tell](tell.md), [ps](ps.md) · [Chats](index.md)
