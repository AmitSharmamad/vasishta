---
title: "Calling"
description: "Tools: rest, grpc, graphql."
---

## What the agent is told

rest calls an installed service's operation as its contract says: the method and endpoint from the key, path and query parameters as named, the body as the contract shapes it. Take what a call needs from results already in this conversation before asking the user. Every response comes back whole: its status, its headers, its body.

Every call outward, on a service, the web, the clock or the sandbox, cites in `citations` every pointer it rests on, whole: the document you read the operation in, document#…, the user's message or the memory that asked for it, the results and memories it relies on. Each citation is read for what it names and asked a fixed question against the call, and the answers are kept beside the result. A call on a service without its document is refused. A call that changes the world is refused when nothing cited asks for it, whether the user's message or a memory, and when the message it cites does not ask for it. A reason that does not say what the call does refuses it too. Cite what bears on the call and nothing else; an empty list is the answer when nothing in the window bears on it.

## Tools

| Tool | What it does |
|---|---|
| [rest](rest.md) | Call an installed REST service by name. |
| [grpc](grpc.md) | Call a method of an installed gRPC service by name: one whose document says tool grpc. |
| [graphql](graphql.md) | Call an installed GraphQL service by name: one whose document says tool graphql. |
