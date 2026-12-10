---
title: "python"
description: "Run Python over the files you were given, by their paths, in a sandbox with no network: pandas, numpy, openpyxl, python-docx, python-pptx, pypdf, matplotlib and pillow are installed."
---

## Synopsis

```
python(code)
```

## Description

Run Python over the files you were given, by their paths, in a sandbox with no network: pandas, numpy, openpyxl, python-docx, python-pptx, pypdf, matplotlib and pillow are installed. Print what you need to know; anything written under $OUT comes back as a file. The working folder is scratch for this run. Not for calling services.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `code` | string | yes | Python source, run as a script. Read the files you were given by their paths; print what you need to know; write any output file under $OUT. |

## Behaviour

- Asks the user first: by the call
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[bash](bash.md) · [Sandbox](index.md)
