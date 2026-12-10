---
title: "Sandbox"
description: "Tools: python, bash."
---

## What the agent is told

python and bash run in the sandbox, with no network, over the files you were given by their paths and what the user mounted from their machine, read-only under /host, which bash lists with ls /host. Print what you need to know; write any output file under $OUT and it comes back as a file. A file you write under $OUT shows in the chat for the user to open; so what the user asks to see, make as a file. The file shows in the chat by itself; never link it in your answer. A result too large or binary for the window comes back as a file too: its path, its type, its size. Open a file by its path; never guess at its contents. python and bash take `wait: false` for a run that will take long while you have other work that does not need its result: the call answers at once that it is running, the result reaches you on its own, and until it does the run is not done.

## Tools

| Tool | What it does |
|---|---|
| [python](python.md) | Run Python in the sandbox; its working folder is scratch. |
| [bash](bash.md) | Run sh in the sandbox; its working folder is scratch. |
