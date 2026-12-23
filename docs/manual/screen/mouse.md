---
title: "mouse"
description: "Move, click, double click, right click or scroll at a point of one window of the user's desktop."
---

## Synopsis

```
mouse(window, action, x, y, scroll_y?)
```

## Description

Move, click, double click, right click or scroll at a point of one window of the user's desktop. Answers the window after it, every control with its point.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `window` | string | yes |  |
| `action` | string | yes |  |
| `x` | integer | yes | From the window's left edge, as its controls give it. |
| `y` | integer | yes | From the window's top edge. |
| `scroll_y` | integer or null | no | Down is positive. |

## Behaviour

- Asks the user first: never
- Reads: by the call
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[keyboard](keyboard.md), [open](open.md), [see](see.md), [close](close.md), [gather](gather.md) · [Screen](index.md)
