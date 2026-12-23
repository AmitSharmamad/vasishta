---
title: "see"
description: "See one window of the user's desktop by its id from ps or open: its words and controls, and a picture of it with image true."
---

## Synopsis

```
see(window, image?)
```

## Description

See one window of the user's desktop by its id from ps or open: its words and controls, and a picture of it with image true.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `window` | string | yes |  |
| `image` | boolean | no | True for a picture of the window too, when you read pictures. |

## Behaviour

- Asks the user first: never
- Reads: always
- Sends out: no
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[mouse](mouse.md), [keyboard](keyboard.md), [open](open.md), [close](close.md), [gather](gather.md) · [Screen](index.md)
