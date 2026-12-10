---
title: "read"
description: "A message's or an event's text by pointer; with none, this chat's table; with chat, that chat's table."
---

## Synopsis

```
read(pointer?, chat?)
```

## Description

A message's or an event's text by pointer; with none, this chat's table; with chat, that chat's table.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `pointer` | string or null | no | Here or in a chat this one came from. |
| `chat` | string or null | no |  |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[fold](fold.md), [unfold](unfold.md) · [Window](index.md)
