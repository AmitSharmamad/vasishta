---
title: "join"
description: "Have the answers of chats you forked without waiting, or of any of your chats: waits until they end, or the first of them, or the time runs out."
---

## Synopsis

```
join(chats, first?, timeout?)
```

## Description

Have the answers of chats you forked without waiting, or of any of your chats: waits until they end, or the first of them, or the time runs out. Answers each one's chat#, where it stands and its answer.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `chats` | list of string | yes | The chats to wait for, chat#hash each. |
| `first` | boolean | no | True: back as soon as one of them ends. |
| `timeout` | integer or null | no | Seconds at most; back with where each one stands. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[new](new.md), [fork](fork.md), [stop](stop.md), [tell](tell.md), [ps](ps.md) · [Chats](index.md)
