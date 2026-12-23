---
title: "gather"
description: "Offer the user the chats and open windows that belong together, side by side, on a desktop that wears the Earth theme."
---

## Synopsis

```
gather(pointers)
```

## Description

Offer the user the chats and open windows that belong together, side by side, on a desktop that wears the Earth theme. There the user can step back from the desktop and see their windows, their chats and your calls to each service from outside. You say what belongs together, never where it goes, and the user sees it when they take the offer. Use it when asked for everything on one matter; open a file first to have it among them. Answers the names of what was found.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `pointers` | list of string | yes | What belongs together: chat#, window#, or the file# an open window shows. |

## Behaviour

- Asks the user first: never
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[mouse](mouse.md), [keyboard](keyboard.md), [open](open.md), [see](see.md), [close](close.md) · [Screen](index.md)
