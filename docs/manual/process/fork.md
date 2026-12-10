---
title: "fork"
description: "Split off part of this task into a chat beside this one; this chat goes on."
---

## Synopsis

```
fork(task, pointers?, wait?)
```

## Description

Split off part of this task into a chat beside this one; this chat goes on. The forked chat starts from your task and the pointers you give, knows this chat as its parent, and ends with an answer for you. Several forks in one step run at once. Answers its chat#, where it stands and its answer.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `task` | string | yes | What the forked chat does, and what it answers with. |
| `pointers` | list of string | no | Results of this chat the forked one will need, result#hash each. |
| `wait` | boolean | no | Leave out to wait for its answer. Say false only when this chat has its own work meanwhile: the call answers at once, and the answer reaches you on its own. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[new](new.md), [join](join.md), [stop](stop.md), [tell](tell.md), [ps](ps.md) · [Chats](index.md)
