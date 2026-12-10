---
title: "fork"
description: "Run part of the task in a chat beside this one; answers with its answer."
---

## Synopsis

```
fork(task, pointers?, wait?)
```

## Description

Run part of the task in a chat beside this one; answers with its answer.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `task` | string | yes | What it does, and what it answers with. |
| `pointers` | list of string | no |  |
| `wait` | boolean | no |  |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[new](new.md), [join](join.md), [stop](stop.md), [tell](tell.md), [ps](ps.md) · [Chats](index.md)
