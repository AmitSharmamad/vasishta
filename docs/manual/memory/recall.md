---
title: "recall"
description: "The memories nearest your words, up to k of each kind or of one kind, best first: id, kind, body, nearness, times shown to you, times you named one."
---

## Synopsis

```
recall(query, k?, kind?)
```

## Description

The memories nearest your words, up to k of each kind or of one kind, best first: id, kind, body, nearness, times shown to you, times you named one.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `query` | string | yes | What you need, in your own words. |
| `k` | integer | no | How many of each kind, at most. |
| `kind` | string or null | no | Only this kind; both when not given. |

## Behaviour

A kernel tool: it works inside the agent and touches nothing outside.

## See also

[remember](remember.md), [revise](revise.md), [forget](forget.md) · [Memory](index.md)
