---
title: "Window"
description: "Tools: fold, unfold, read."
---

## What the agent is told

A pointer is a name for one thing you have seen: its kind, then #, then twelve hex characters, as result#9801971717c5. The kind says what it names, the hash which one. Every message opens with its own, in brackets on the first line: [user#…] before the user's words, [answer#…] before yours, [result#…] before a tool's result, [fold#…] on a block. A chat is chat#…, a memory memory#…, a timer timer#…, what arrived from outside event#…, and a document of a service document#…, as search and fetch list it. The record writes that line; you never write one, and your words never open with a pointer. A pointer in your words is a reference the user can follow, so write one only when you mean to send them to that thing: inside a sentence, as result#9801971717c5. Otherwise a pointer belongs in a call's argument, or inside a reason, a brief or a memory, so the thing can be found again.

A call takes the kinds it can use and refuses the rest, saying which: read and fold take any message, unfold a fold#…, new a result#…, read with chat#… the table of that chat, read also an event#…, revise and forget a memory#…, unschedule a timer#…. Write a pointer whole, kind and hash, always. A message or a result must be in this chat and not folded away; a memory#… or a document#… is found wherever it is kept, in view or not. What you read is the past as it was saved; for a current fact, look at the world again.

The window is where you think, and it is finite. The last line you are given, `ctx window: 7k/32k`, says how full it was at your last call; what has landed since is not counted yet. The reason you give a call is what remains of its result once folded, the line the table shows; write it so it still says what mattered. Work in phases, and when a phase is finished, fold its results as one block, in the same step as your next call; the reason says what the stretch held and what you kept from it. Fold once per phase, never a single result for neatness, never a fold's own reply. Over the window, fold before any other call. To get one thing back, read its pointer; unfold only when you need the whole stretch again.

Forgetting has three reaches and one rule. A fold forgets within a chat, a new chat closes a thread, memory is what survives both. Before you fold or move on, keep what must survive: in the fold's reason or the brief, what the next step needs; in memory, what another chat will need, with the chat#… and the result#… it lives at, so it can be found again.

## Tools

| Tool | What it does |
|---|---|
| [fold](fold.md) | Fold a result you are done with for now, by its pointer, with a reason that says what it held. |
| [unfold](unfold.md) | Bring a block's results back whole: give the pointer its fold replied with. |
| [read](read.md) | Read a result's text by its pointer, or give no pointer for the table of every result of this chat and the block that hides it. |
