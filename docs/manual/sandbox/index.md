---
title: "Sandbox"
description: "Tools: python, bash."
---

## What the agent is told

The sandbox is where your code runs, python or bash, with no network:
  your files: the files you were given, by their paths.
  /host: the folders the user mounted from their machine, read-only; ls /host lists them.
  $OUT: what you write here comes back as a file and shows in the chat for the user to open.

Rules:
  Print what you need to know; make what the user asks to see as a file under $OUT.
  The file shows in the chat by itself; never link it in your answer.
  Open a file by its path; never guess at its contents.
  Set wait false only for a long run while you have other work that does not need it; its result reaches you on its own, and until then the run is not done.

## Tools

| Tool | What it does |
|---|---|
| [python](python.md) | Run Python in the sandbox; its working folder is scratch. |
| [bash](bash.md) | Run sh in the sandbox; its working folder is scratch. |
