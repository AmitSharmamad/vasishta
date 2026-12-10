---
title: "keyboard"
description: "Type text, or press special keys, on the user's open desktop, where the last click put the focus."
---

## Synopsis

```
keyboard(text?, keys?)
```

## Description

Type text, or press special keys, on the user's open desktop, where the last click put the focus. Returns the screen after it, as mouse does. Asks the user first.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `text` | string | no | What to type. With keys, the one character pressed with them, or nothing. |
| `keys` | list of string | no | Special keys pressed together, the held ones first: ['Enter'], ['Shift', 'Tab'], or ['Meta'] with the text 'a' to select all. |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[mouse](mouse.md) · [Screen](index.md)
