---
title: "mouse"
description: "Move, click, double click, right click or scroll at a point of the user's desktop."
---

## Synopsis

```
mouse(action, x, y, scroll_y?)
```

## Description

Move, click, double click, right click or scroll at a point of the user's desktop. Answers the screen after it, every control with its point.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `action` | string | yes |  |
| `x` | integer | yes |  |
| `y` | integer | yes |  |
| `scroll_y` | integer or null | no | Down is positive. |

## Behaviour

- Asks the user first: never
- Reads: by the call
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[keyboard](keyboard.md), [open](open.md), [see](see.md), [close](close.md) · [Screen](index.md)
