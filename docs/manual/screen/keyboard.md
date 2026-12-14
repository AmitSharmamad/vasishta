---
title: "keyboard"
description: "Type or press keys where the focus is; answers the screen."
---

## Synopsis

```
keyboard(text?, keys?)
```

## Description

Type or press keys where the focus is; answers the screen.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `text` | string | no |  |
| `keys` | list of string | no | Held ones first: ['Shift', 'Tab'], or ['Meta'] with text 'a'. |

## Behaviour

- Asks the user first: never
- Reads: never
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[mouse](mouse.md), [open](open.md), [see](see.md), [close](close.md) · [Screen](index.md)
