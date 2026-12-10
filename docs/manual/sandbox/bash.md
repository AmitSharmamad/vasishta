---
title: "bash"
description: "Run sh in the sandbox; its working folder is scratch."
---

## Synopsis

```
bash(script)
```

## Description

Run sh in the sandbox; its working folder is scratch. Has ls, cat, head, wc, grep, sed, awk, find, sort, jq, file, unzip, tar. For heavy work or charts, python.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `script` | string | yes |  |

## Behaviour

- Asks the user first: by the call
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[python](python.md) · [Sandbox](index.md)
