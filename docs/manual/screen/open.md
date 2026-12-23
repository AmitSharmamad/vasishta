---
title: "open"
description: "Open what a pointer names in its window on the user's desktop, in a workspace of your own: a file, a chat, a message or result, a memory, a document, a timer, a window, or an app."
---

## Synopsis

```
open(pointer)
```

## Description

Open what a pointer names in its window on the user's desktop, in a workspace of your own: a file, a chat, a message or result, a memory, a document, a timer, a window, or an app. Answers the window; see it, then close it when done.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `pointer` | string | yes | What to open, as its pointer: file#/files/plan.md, chat#, memory#, document#, timer#, window#, app#name, or a message or result of this chat. |

## Behaviour

- Asks the user first: by the call
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[mouse](mouse.md), [keyboard](keyboard.md), [see](see.md), [close](close.md), [gather](gather.md) · [Screen](index.md)
