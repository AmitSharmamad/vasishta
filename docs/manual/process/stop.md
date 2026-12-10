---
title: "stop"
description: "Cut a chat you forked and no longer need, where it is; the chats it forked stop with it."
---

## Synopsis

```
stop(chats)
```

## Description

Cut a chat you forked and no longer need, where it is; the chats it forked stop with it. What it already did stays done.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `chats` | list of string | yes | Chats this one forked, chat#hash each; theirs stop with them. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[new](new.md), [fork](fork.md), [join](join.md), [tell](tell.md), [ps](ps.md) · [Chats](index.md)
