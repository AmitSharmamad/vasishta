---
title: "Manual"
description: "Every tool the agent has, and what it is told."
---

Every tool the agent has and what it is told about each, in its own words, taken from the code each time the manual is made.

## Tools A to Z

| Tool | What it does |
|---|---|
| [bash](sandbox/bash.md) | Run sh in the sandbox; its working folder is scratch. |
| [close](screen/close.md) | Close a window you opened on the user's desktop; answers the screen after it. |
| [fetch](world/fetch.md) | Read operations in full by the keys search gave, each under the document# you cite. |
| [fold](window/fold.md) | Fold the results from first to last into one block; answers its fold#. |
| [forget](memory/forget.md) | Delete a memory. |
| [fork](process/fork.md) | Run part of the task in a chat beside this one, in a window of its own; its answer comes to this chat on its own when it ends. |
| [gather](screen/gather.md) | Offer the user the chats and open windows that belong together, side by side, on a desktop that wears the Earth theme. |
| [graphql](world/graphql.md) | Send a GraphQL query or mutation to an installed service, as its contract says: a name under types stands for that type's fields, and a type not spelled there is read with fetch, key 'type Name'. |
| [grpc](world/grpc.md) | Send a gRPC call to an installed service, as its contract says: a name under types stands for that type's fields, and a name ending in ? may be left out. |
| [install](world/install.md) | Install services from specs, one tool a batch, or .agent packages. |
| [join](process/join.md) | Wait for your chats' answers: all, or the first with first. |
| [keyboard](screen/keyboard.md) | Type or press keys in one window of the user's desktop, where the last click in it landed; answers the window. |
| [mouse](screen/mouse.md) | Move, click, double click, right click or scroll at a point of one window of the user's desktop. |
| [new](process/new.md) | Move the work to a new chat; this one ends and stays whole. |
| [open](screen/open.md) | Open what a pointer names in its window on the user's desktop, in a workspace of your own: a file, a chat, a message or result, a memory, a document, a timer, a window, or an app. |
| [ps](process/ps.md) | Your chats running now, and the windows open on the user's desktop. |
| [python](sandbox/python.md) | Run Python in the sandbox; its working folder is scratch. |
| [read](window/read.md) | A message's or an event's text by pointer; with none, this chat's table; with chat, that chat's text or table. |
| [recall](memory/recall.md) | The memories nearest your words, best first. |
| [remember](memory/remember.md) | Keep one memory; answers its id. |
| [rest](world/rest.md) | Send a REST call to an installed service, as its contract says. |
| [revise](memory/revise.md) | Change a memory; only what you give changes. |
| [schedule](events/schedule.md) | Fire on a cron line; asks the user first. |
| [scheduled](events/scheduled.md) | Your timers nearest a query, or all of them with none. |
| [search](world/search.md) | Search the installed services' documents by meaning. |
| [see](screen/see.md) | See one window of the user's desktop by its id from ps or open: its words and controls, and a picture of it with image true. |
| [stop](process/stop.md) | Stop chats you forked, and the chats they forked. |
| [tell](process/tell.md) | Send words to another of your chats; it reads them before its next step, and one at rest wakes. |
| [unfold](window/unfold.md) | Bring a block's results back whole. |
| [uninstall](world/uninstall.md) | Remove services and packages with all they brought: documents, sign-in, credentials, webhooks, events, notifications, a package's app. |
| [unschedule](events/unschedule.md) | Remove a timer and its past fires; asks the user first. |
| [update](world/update.md) | Replace installed services' documents from new specs, each written to /protocols/<tool>/schema.json. |
| [web](world/web.md) | Send a call to the live web through the pinned engine, as its documentation says, naming no service. |
| [webhook](events/webhook.md) | Listen to an installed service's events; asks the user first. |
