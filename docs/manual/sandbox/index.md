---
title: "Sandbox"
description: "Tools: python, bash."
---

## What the agent is told

The sandbox is where your code runs, python or bash, with no network:
  your files: the files you were given or made, by their paths.
  /host: what the user mounted from their machine, read-only.
  $OUT: what you write here comes back as a file and shows in the chat by itself; never link it.
Print what you need to know; make what the user asks to see as a file under $OUT.

## Tools

| Tool | What it does |
|---|---|
| [python](python.md) | Run Python in the sandbox; its working folder is scratch. |
| [bash](bash.md) | Run sh in the sandbox; its working folder is scratch. |
