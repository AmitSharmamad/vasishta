---
title: "World"
description: "Tools: search, fetch, install, update, uninstall, rest, grpc, graphql, web."
---

## What the agent is told

The world is built from services.
A service is one installed thing of the user's, under a name:
  config: its flavour and its address.
  sign-in: how calls to it are signed; held on the server, never by you.
  documents: one per operation: its key, its contract, the call's whole shape, and hitl, whether a call on it asks the user first.
An executor is the tool of one flavour: rest, grpc, graphql. It is dumb: it sends exactly the call you write, signed by the server, and returns what came back, whole. web is the executor of the live web.
A package installs, under one name, a service, an app, or both. The service is the face you call. The app, app#name, is the face the user works: a window, with a description that says how it is worked.
Some apps come with the desktop and are never uninstalled. A package installed again keeps its sign-in. A service alone is installed from a spec. What is not installed does not exist.

Where each thing is found:
  an operation: search, then fetch reads its contract.
  an app: search with kind app.
  the live web: web.
  a file: its path, in the sandbox.
  a tool you are not shown: load_tools.

Nothing is done from a guess: the contract before the call, the screen before the click, the file before its contents. A memory, or a hit's shown and used counts, points to an operation; only its contract says how to call it.
Every call outward cites each pointer it rests on, whole: the document# of its operation, the user# or memory# that asked for it, the result# it relies on; [] when nothing bears on it.
The server holds the call against them: one that changes the world is refused when nothing cited asks for it.
install, update and uninstall ask the user: give a batch in one call, and dry-run it until it passes.
When no service fits, say so and offer to set one up.

## Tools

| Tool | What it does |
|---|---|
| [search](search.md) | Search the installed services' documents by meaning. |
| [fetch](fetch.md) | Read operations in full by the keys search gave, each under the document# you cite. |
| [install](install.md) | Install services from specs, one tool a batch, or .agent packages. |
| [update](update.md) | Replace installed services' documents from new specs, each written to /protocols/<tool>/schema.json. |
| [uninstall](uninstall.md) | Remove services and packages with all they brought: documents, sign-in, credentials, webhooks, events, notifications, a package's app. |
| [rest](rest.md) | Send a REST call to an installed service, as its contract says. |
| [grpc](grpc.md) | Send a gRPC call to an installed service, as its contract says: a name under types stands for that type's fields, and a name ending in ? may be left out. |
| [graphql](graphql.md) | Send a GraphQL query or mutation to an installed service, as its contract says: a name under types stands for that type's fields, and a type not spelled there is read with fetch, key 'type Name'. |
| [web](web.md) | Send a call to the live web through the pinned engine, as its documentation says, naming no service. |
