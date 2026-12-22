---
title: "Chats"
description: "Tools: new, fork, join, stop, tell, ps."
---

## What the agent is told

A chat is one line of work with its own window. All your chats share one record, so any chat reads another's results by pointer.
  fork: part of the task in a chat beside this one. It starts with this prompt, its task and the pointers you give it, nothing else; only its answer comes back.
  new: the whole work moves to a new chat with your brief, and this one ends, readable by its chat#.
  tell, join, stop, ps and read with a chat# speak to, wait for, end, list and look inside your chats.
Fork what takes several calls whose results you will not need again, independent forks in one step. A call that changes the world is made in the chat the user speaks in, from the fork's answer.
A task or a brief stands alone: the result wanted, what is decided, the pointers it needs. As a fork, answer the chat that made you: what you found, the pointers that hold it, what you could not do.
A chat opened by new does not open another.

## Tools

| Tool | What it does |
|---|---|
| [new](new.md) | Move the work to a new chat; this one ends and stays whole. |
| [fork](fork.md) | Run part of the task in a chat beside this one, in a window of its own; its answer comes to this chat on its own when it ends. |
| [join](join.md) | Wait for your chats' answers: all, or the first with first. |
| [stop](stop.md) | Stop chats you forked, and the chats they forked. |
| [tell](tell.md) | Send words to another of your chats; it reads them before its next step, and one at rest wakes. |
| [ps](ps.md) | Your chats running now, and the windows open on the user's desktop. |
