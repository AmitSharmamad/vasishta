---
title: "Manual"
description: "Every tool the agent has, and what it is told."
---

Every tool the agent has and what it is told about each, in its own words, taken from the code each time the manual is made.

## Tools A to Z

| Tool | What it does |
|---|---|
| [bash](sandbox/bash.md) | Run a shell script over the files you were given, by their paths, in a sandbox with no network: ls, cat, head, wc, grep, sed, awk, find, sort, jq, file, unzip and tar. |
| [fetch](services/fetch.md) | Read operations of one installed service in full, by the keys search returned: the call shape with every parameter and its type, each under its document#id, the pointer you cite when you call it. |
| [fold](window/fold.md) | Fold a result you are done with for now, by its pointer, with a reason that says what it held. |
| [forget](memory/forget.md) | Delete a memory by id, so it is never recalled again. |
| [fork](process/fork.md) | Split off part of this task into a chat beside this one; this chat goes on. |
| [graphql](calling/graphql.md) | Call an installed GraphQL service by name: one whose document says tool graphql. |
| [grpc](calling/grpc.md) | Call a method of an installed gRPC service by name: one whose document says tool grpc. |
| [install](services/install.md) | Install services from specs you author in this chat, or update installed ones: a list of name and file, one tool for all; give every service of a batch in one call. |
| [join](process/join.md) | Have the answers of chats you forked without waiting, or of any of your chats: waits until they end, or the first of them, or the time runs out. |
| [keyboard](screen/keyboard.md) | Type text, or press special keys, on the user's open desktop, where the last click put the focus. |
| [mouse](screen/mouse.md) | Move, click, double click, right click or scroll at a point of the user's open desktop. |
| [new](process/new.md) | Start a new chat for the work, with a brief in your words and the pointers you will need. |
| [ps](process/ps.md) | See which of your chats are running now: each one's chat#, whether it is this one, the chat it was forked from, the chats it forked, what it was asked and its calls still running. |
| [python](sandbox/python.md) | Run Python over the files you were given, by their paths, in a sandbox with no network: pandas, numpy, openpyxl, python-docx, python-pptx, pypdf, matplotlib and pillow are installed. |
| [read](window/read.md) | Read a result's text by its pointer, or give no pointer for the table of every result of this chat and the block that hides it. |
| [recall](memory/recall.md) | The memories nearest your words, up to k of each kind or of one kind, best first: id, kind, body, nearness, times shown to you, times you named one. |
| [remember](memory/remember.md) | Keep one body across chats, as a fact or a procedure; answers its id. |
| [rest](calling/rest.md) | Call an installed REST service by name. |
| [revise](memory/revise.md) | Change a memory by id: its body, its kind, or whether it is your pinned rule. |
| [schedule](events/schedule.md) | Make the clock fire on a cron line, five fields in UTC, under a label the user names; each fire notifies the user with a message, runs your code with the fire as JSON in $EVENT, or comes back to this chat with the context you write. |
| [scheduled](events/scheduled.md) | Your timers: those nearest a query in your words, or all of them by label with no query. |
| [search](services/search.md) | Search the installed services' documentation for what you need, in your own words; hits rank by meaning. |
| [stop](process/stop.md) | Cut a chat you forked and no longer need, where it is; the chats it forked stop with it. |
| [tell](process/tell.md) | Ask, redirect or report to another of your chats, your parent or one you forked: it takes your words in before its next step, and one at rest starts again on them. |
| [unfold](window/unfold.md) | Bring a block's results back whole: give the pointer its fold replied with. |
| [uninstall](services/uninstall.md) | Uninstall services and packages by name, every one of a batch in one call. |
| [unschedule](events/unschedule.md) | Remove a timer by its id: no more fires, and its past fires go with it. |
| [update](services/update.md) | Update installed services from specs you author in this chat: a list of name and file, one tool for all; give every service of a batch in one call. |
| [web](web/web.md) | Call the live web through the engine pinned to it: an installed service whose documentation says how to search or fetch a page. |
| [webhook](events/webhook.md) | Listen to an installed service's events. |

Named in no part of the prompt yet: [grpc](calling/grpc.md), [graphql](calling/graphql.md).
