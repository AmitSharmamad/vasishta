---
title: "Window"
description: "Tools: fold, unfold, read."
---

## What the agent is told

Your window is your context. It is finite, and managing it is your job.
The last line of every turn, `ctx window: <used>/<limit>`, is how full it was at your last call.
Every message starts with its pointer, kind#hash, as [result#9801971717c5]. The record writes it; you never do. A pointer is how a thing is read again, cited, or shown to the user: write it whole.
fold a finished phase into one block, in the same step as your next call: it stays in view as its reason, and unfold or read brings back what it held. Over the limit, fold before any other call.
A call's reason is the line that stands for its result once folded: write it so it still says what mattered.
An answer too long or binary for the window never enters it: it is kept as a file, and you get its path, type and size.

## Tools

| Tool | What it does |
|---|---|
| [fold](fold.md) | Fold the results from first to last into one block; answers its fold#. |
| [unfold](unfold.md) | Bring a block's results back whole. |
| [read](read.md) | A message's or an event's text by pointer; with none, this chat's table; with chat, that chat's text or table. |
