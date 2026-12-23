---
title: "keyboard"
description: "Type or press keys in one window of the user's desktop, where the last click in it landed; answers the window."
---

## Synopsis

```
keyboard(window, text?, keys?)
```

## Description

Type or press keys in one window of the user's desktop, where the last click in it landed; answers the window.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `window` | string | yes |  |
| `text` | string | no |  |
| `keys` | list of string | no | Held ones first: ['Shift', 'Tab'], or ['Meta'] with text 'a'. |

## Behaviour

- Asks the user first: never
- Reads: never
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[mouse](mouse.md), [open](open.md), [see](see.md), [close](close.md), [gather](gather.md) · [Screen](index.md)
