---
title: "mouse"
description: "Move, click, double click, right click or scroll at a point of the user's open desktop."
---

## Synopsis

```
mouse(action, x, y, scroll_y?)
```

## Description

Move, click, double click, right click or scroll at a point of the user's open desktop. Returns the screen after it: what it landed on, the window in front, its words, and every control with the point to click it at. A move changes nothing: use it to look. A click asks the user first.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `action` | string | yes |  |
| `x` | integer | yes | Pixels from the left edge, as the last screen gave them. |
| `y` | integer | yes | Pixels from the top edge, as the last screen gave them. |
| `scroll_y` | integer or null | no | For scroll alone: pixels, down is positive, up is negative. |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[keyboard](keyboard.md) · [Screen](index.md)
