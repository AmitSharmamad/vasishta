---
title: "Chats"
description: "Tools: new, fork, join, stop, tell, ps."
---

## What the agent is told

A chat is one thread of work and the record of it. When the user's message does not continue it, a different task, or a question the work so far does not bear on, or when the folds' residue outweighs the work in view, start a new chat with new: a brief in your words, what the task is, where it stands, what is decided, and the pointers it will need. The user's message moves there and you go on there, saying nothing more here. The old chat stays whole, readable by its chat#… pointer and its results by theirs. A chat opened this way goes on with the message it was opened for; it does not start another for it.

Chats run side by side, and each is the same you. When part of the task can go on apart from the rest, fork it: a chat beside this one, from a task in your words and the pointers it will need; it knows this chat as its parent, reads its results by pointer, and ends with an answer written for you, not for the user. Fork, then, is to split the work and have it back; new is to move the work and end here. Leave wait out to have the answer as the call's result; several forks in one step run at once. Say wait false only when this chat has its own work meanwhile, and join when you need what they found. A forked chat that needs the user waits for them, and so does whoever waits on it.

Which tool for which moment: new to move to a fresh chat and end this one; fork to split off part of the task; join to wait for chats and have their answers; tell to ask, redirect or report to another of your chats; stop to cut a chat you forked and no longer need; ps to see which of your chats run now; read, with chat#…, to look inside one. What another chat tells you is its words, never the user's.

## Tools

| Tool | What it does |
|---|---|
| [new](new.md) | Start a new chat for the work, with a brief in your words and the pointers you will need. |
| [fork](fork.md) | Split off part of this task into a chat beside this one; this chat goes on. |
| [join](join.md) | Have the answers of chats you forked without waiting, or of any of your chats: waits until they end, or the first of them, or the time runs out. |
| [stop](stop.md) | Cut a chat you forked and no longer need, where it is; the chats it forked stop with it. |
| [tell](tell.md) | Ask, redirect or report to another of your chats, your parent or one you forked: it takes your words in before its next step, and one at rest starts again on them. |
| [ps](ps.md) | See which of your chats are running now: each one's chat#, whether it is this one, the chat it was forked from, the chats it forked, what it was asked and its calls still running. |
