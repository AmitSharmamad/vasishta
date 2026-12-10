---
title: "keyboard"
description: "Type or press keys where the focus is; answers the screen."
---

## Synopsis

```
keyboard(text?, keys?)
```

## Description

Type or press keys where the focus is; answers the screen. Asks the user.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `text` | string | no |  |
| `keys` | list of string | no | Held ones first: ['Shift', 'Tab'], or ['Meta'] with text 'a'. |

## Behaviour

- Asks the user first: always
- Reads: never
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[mouse](mouse.md) · [Screen](index.md)
