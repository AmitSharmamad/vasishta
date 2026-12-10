---
title: "tell"
description: "Ask, redirect or report to another of your chats, your parent or one you forked: it takes your words in before its next step, and one at rest starts again on them."
---

## Synopsis

```
tell(chat, text)
```

## Description

Ask, redirect or report to another of your chats, your parent or one you forked: it takes your words in before its next step, and one at rest starts again on them. A chat waiting in fork or join is woken by it.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `chat` | string | yes | The chat to tell, chat#hash. |
| `text` | string | yes | What it is told, in your words. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[new](new.md), [fork](fork.md), [join](join.md), [stop](stop.md), [ps](ps.md) · [Chats](index.md)
