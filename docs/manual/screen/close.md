---
title: "close"
description: "Close a window you opened on the user's desktop; answers the screen after it."
---

## Synopsis

```
close(window)
```

## Description

Close a window you opened on the user's desktop; answers the screen after it.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `window` | string | yes |  |

## Behaviour

- Asks the user first: never
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[mouse](mouse.md), [keyboard](keyboard.md), [open](open.md), [see](see.md), [gather](gather.md) · [Screen](index.md)
