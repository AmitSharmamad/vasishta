---
title: "read"
description: "Read a result's text by its pointer, or give no pointer for the table of every result of this chat and the block that hides it."
---

## Synopsis

```
read(pointer?, chat?)
```

## Description

Read a result's text by its pointer, or give no pointer for the table of every result of this chat and the block that hides it. An event's pointer reads what arrived. A read is the past; for a current fact, look at the world again.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `pointer` | string or null | no | A message to read by its pointer, an event's too, here or in a chat this one came from; none for the table. |
| `chat` | string or null | no | Another chat, chat#hash as its opening line names it, for its table. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[fold](fold.md), [unfold](unfold.md) · [Window](index.md)
