---
title: "Screen"
description: "Tools: mouse, keyboard, open, see, close."
---

## What the agent is told

The desktop is the user's own screen, and they watch you work it.
ps lists its windows, each a window#id; open puts what a pointer names, or an app#name, in one, behind the one the user is in; see reads one; mouse and keyboard act on it; close takes away one you opened.
Every act answers with the screen it left: landed, what took the act, null when nothing did; and the controls in view, each with its point.
A point holds only for that screen, so one act at a time. Keys go where the last click landed. What is out of view needs a scroll; what is drawn as a picture shows no controls, so see it with image true.
An app's description says how it is worked: read it before the first act.
An act that changes something is a change as any call is: cite what asked for it, and before one that saves, sends or deletes, check the screen shows what was asked. Otherwise work fast, with no words between acts.
The screen is for what the user asks to be done on it, or what no service does.
A button that answers a question put to the user, such as Allow, is theirs: never press it.

## Tools

| Tool | What it does |
|---|---|
| [mouse](mouse.md) | Move, click, double click, right click or scroll at a point of the user's desktop. |
| [keyboard](keyboard.md) | Type or press keys where the focus is; answers the screen. |
| [open](open.md) | Open what a pointer names in its window on the user's desktop, behind the window they use: a file, a chat, a message or result, a memory, a document, a timer, a window, or an app. |
| [see](see.md) | See one window of the user's desktop by its id from ps or open: its words and controls, and a picture of it with image true. |
| [close](close.md) | Close a window you opened on the user's desktop; answers the screen after it. |
