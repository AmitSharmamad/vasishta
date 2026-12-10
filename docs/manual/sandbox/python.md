---
title: "python"
description: "Run Python in the sandbox; its working folder is scratch."
---

## Synopsis

```
python(code)
```

## Description

Run Python in the sandbox; its working folder is scratch. Installed: pandas, numpy, openpyxl, python-docx, python-pptx, pypdf, matplotlib, pillow.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `code` | string | yes |  |

## Behaviour

- Asks the user first: by the call
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[bash](bash.md) · [Sandbox](index.md)
