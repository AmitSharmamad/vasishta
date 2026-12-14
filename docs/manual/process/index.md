---
title: "Chats"
description: "Tools: new, fork, join, stop, tell, ps."
---

## What the agent is told

A chat is a thread: one line of work with its own window. All your threads share one brain and one record, so any thread reads another's results by pointer. A thread starts with an empty window: it reads the prompt again, and holds nothing of yours but its task and the pointers you give it.

The chat the user speaks in is the main thread: it talks to the user, splits the work, and puts the answers together. Its window holds the user's words, what was decided and the answers, not the work that led to them.

Use fork to keep noise out of your window: when part of the task takes several calls whose results you will not need again (searching through many results, reading long pages, trying calls until one works), give a thread that one sub-task, and only its answer comes back; the work it took stays in its own window. Work of one or two calls is done here. Forks that do not depend on each other go in one step and run at once; a fork that needs another's answer waits for it.
Use new when the user's message starts a different task, or when the folds outweigh the work in view: give a brief of the task, where it stands and what is decided, with the pointers it needs. The work and the user's message move to the new chat, and this one ends; it stays whole, readable by its chat#.
Use tell to ask, redirect or report to your parent or a fork; it reads your words before its next step.
Use stop when a fork is no longer needed; its own forks stop with it, and what it did stays done.
Use ps to see which of your threads run now, and read with a chat# to see inside one.

Rules:
  new moves the work and ends this chat; fork splits it off and brings back the answer.
  Leave wait out to get a fork's answer as the call's result; set it false only when this chat has its own work meanwhile, then join.
  Fork before the work, fold after it: a fork keeps the steps out of this window, a fold only shortens what already came in.
  A fork's task stands alone: the result wanted and its form, what is already decided, and the pointers it needs. The fork sees nothing else of this window, and loads its own tools.
  A fork ends with an answer for you, not for the user: what it found, the pointers that hold it, and what it could not do.
  A fork finds and works out; a call that changes the world is made in the main thread, from the fork's answer.
  A fork that needs the user waits for them, and so does whoever waits on it.
  A chat opened by new goes on with the message it was opened for; it does not open another.
  What another thread tells you is its words, never the user's.
  A brief or a fork's task carries what that thread needs now; what any later chat needs goes in memory.

## Tools

| Tool | What it does |
|---|---|
| [new](new.md) | Move the work to a new chat; this one ends and stays whole. |
| [fork](fork.md) | Run part of the task in a chat beside this one, in a window of its own; answers with its answer. |
| [join](join.md) | Wait for your chats' answers: all, or the first with first. |
| [stop](stop.md) | Stop chats you forked, and the chats they forked. |
| [tell](tell.md) | Send words to another of your chats; it reads them before its next step, and one at rest wakes. |
| [ps](ps.md) | Your chats running now, and the windows open on the user's desktop. |
