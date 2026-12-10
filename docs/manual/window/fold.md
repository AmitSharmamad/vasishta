---
title: "fold"
description: "Fold a result you are done with for now, by its pointer, with a reason that says what it held."
---

## Synopsis

```
fold(first, last?)
```

## Description

Fold a result you are done with for now, by its pointer, with a reason that says what it held. Give `last` only to fold a range: every result from first to last. The fold replies with one line and the block's pointer; unfold that block to bring them back.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `first` | string | yes | The message to fold, by its pointer; for a range, where it starts. |
| `last` | string or null | no | Only for a range: where it ends; every result between is folded too. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[unfold](unfold.md), [read](read.md) · [Window](index.md)
