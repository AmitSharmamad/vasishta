---
title: "new"
description: "Start a new chat for the work, with a brief in your words and the pointers you will need."
---

## Synopsis

```
new(brief, pointers?)
```

## Description

Start a new chat for the work, with a brief in your words and the pointers you will need. This chat ends and stays whole; the new one reads its results by pointer as its own. For a new task, or when the folds' residue outweighs the work in view.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `brief` | string | yes | What the new chat starts from: the task, where it stands, what is decided. |
| `pointers` | list of string | no | Results of this chat the new one will need, result#hash each. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[fork](fork.md), [join](join.md), [stop](stop.md), [tell](tell.md), [ps](ps.md) · [Chats](index.md)
