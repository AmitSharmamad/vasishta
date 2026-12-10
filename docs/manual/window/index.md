---
title: "Window"
description: "Tools: fold, unfold, read."
---

## What the agent is told

Your window is your context. It is finite, and managing it is your job.
The last line of every turn, `ctx window: <used>/<limit>`, is how full it was at your last call.

Every message starts with its pointer, kind#hash, as [result#9801971717c5]. The record writes it; you never do. Write a pointer whole, and in your answer only to send the user to that thing.

Fold the results you no longer need in full into one block, with a reason that sums up what they held and what you kept; the block stays in view as that summary. When you need them back, unfold the block, or read one result by its pointer.
Use fold and unfold to keep the window to what the task needs:
  fold a finished phase as one block, in the same step as your next call;
  never fold a single result, or a fold's reply;
  over the limit, fold before any other call.

A call's reason is the line that stands for its result once folded: write it so it still says what mattered.

Offload: an answer too long or binary for the window does not enter it. It is kept as a file and you get its path, type and size; open it by its path with python or bash, and read only what you need.

## Tools

| Tool | What it does |
|---|---|
| [fold](fold.md) | Fold the results from first to last into one block; answers its fold#. |
| [unfold](unfold.md) | Bring a block's results back whole. |
| [read](read.md) | A message's or an event's text by pointer; with none, this chat's table; with chat, that chat's table. |
