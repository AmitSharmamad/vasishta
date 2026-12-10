---
title: "bash"
description: "Run a shell script over the files you were given, by their paths, in a sandbox with no network: ls, cat, head, wc, grep, sed, awk, find, sort, jq, file, unzip and tar."
---

## Synopsis

```
bash(script)
```

## Description

Run a shell script over the files you were given, by their paths, in a sandbox with no network: ls, cat, head, wc, grep, sed, awk, find, sort, jq, file, unzip and tar. Print what you need to know; anything written under $OUT comes back as a file. The working folder is scratch for this run. Folders of the user's machine the user has mounted appear read-only under /host<their path>; ls /host to see which. Not for calling services, heavy work or charts; use python.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `script` | string | yes | A shell script, run by sh. Read the files you were given by their paths, and the user's mounted folders under /host; print what you need to know; write any output file under $OUT. |

## Behaviour

- Asks the user first: by the call
- Reads: always
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[python](python.md) · [Sandbox](index.md)
