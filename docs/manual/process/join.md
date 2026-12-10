---
title: "join"
description: "Wait for your chats' answers: all, or the first with first."
---

## Synopsis

```
join(chats, first?, timeout?)
```

## Description

Wait for your chats' answers: all, or the first with first.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `chats` | list of string | yes |  |
| `first` | boolean | no |  |
| `timeout` | integer or null | no | Seconds. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[new](new.md), [fork](fork.md), [stop](stop.md), [tell](tell.md), [ps](ps.md) · [Chats](index.md)
