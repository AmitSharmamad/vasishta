---
title: "Chats"
description: "Tools: new, fork, join, stop, tell, ps."
---

## What the agent is told

A chat is one line of work and its record. Several can run at once; each is you, with its own window.

Use new when the user's message starts a different task, or when the folds outweigh the work in view: give a brief of the task, where it stands and what is decided, with the pointers it needs. The work and the user's message move to the new chat, and this one ends; it stays whole, readable by its chat#.
Use fork when part of the task can run apart from the rest: give the task and the pointers it needs. The fork knows this chat as its parent and ends with an answer for you, not for the user.
Use join when you need the answers of forks you did not wait for.
Use tell to ask, redirect or report to your parent or a fork; it reads your words before its next step.
Use stop when a fork is no longer needed; its own forks stop with it, and what it did stays done.
Use ps to see which of your chats run now, and read with a chat# to see inside one.

Rules:
  new moves the work and ends this chat; fork splits the work and brings it back.
  Leave wait out to get a fork's answer as the call's result; set it false only when this chat has its own work meanwhile, then join.
  Several forks in one step run at once.
  A fork that needs the user waits for them, and so does whoever waits on it.
  A chat opened by new goes on with the message it was opened for; it does not open another.
  What another chat tells you is its words, never the user's.
  A brief or a fork's task carries what that chat needs now; what any later chat needs goes in memory.

## Tools

| Tool | What it does |
|---|---|
| [new](new.md) | Move the work to a new chat; this one ends and stays whole. |
| [fork](fork.md) | Run part of the task in a chat beside this one; answers with its answer. |
| [join](join.md) | Wait for your chats' answers: all, or the first with first. |
| [stop](stop.md) | Stop chats you forked, and the chats they forked. |
| [tell](tell.md) | Send words to another of your chats; it reads them before its next step, and one at rest wakes. |
| [ps](ps.md) | Your chats running now. |
