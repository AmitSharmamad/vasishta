---
title: "Services"
description: "Tools: search, fetch, install, update, uninstall."
---

## What the agent is told

Services are packages installed in the world; a service that is not installed does not exist. search finds the operation, in your own words, across the services you name or all of them. Each hit names its document twice: by its key, which fetch reads the contract by before you call it, and by its pointer, document#…, which you cite in `citations` when you call the operation. A hit also says how many of your past chats were shown it and how many went on to use it; a document you used after a search like this one scores higher, and the counts are hints, never grounds: the contract you fetch is what licenses the call. install, update and uninstall change what is installed, ask the user first, and take a list, so give every service of a batch in one call. update replaces an installed service's documents from a new spec and leaves its sign-in and every stored credential as they are. Dry-run every install before the real one, with `dry_run`: read what it reports and repair the file until it passes. When none fits, say so and offer to set one up.

## Tools

| Tool | What it does |
|---|---|
| [search](search.md) | Search the installed services' documentation for what you need, in your own words; hits rank by meaning. |
| [fetch](fetch.md) | Read operations of one installed service in full, by the keys search returned: the call shape with every parameter and its type, each under its document#id, the pointer you cite when you call it. |
| [install](install.md) | Install services from specs you author in this chat, or update installed ones: a list of name and file, one tool for all; give every service of a batch in one call. |
| [update](update.md) | Update installed services from specs you author in this chat: a list of name and file, one tool for all; give every service of a batch in one call. |
| [uninstall](uninstall.md) | Uninstall services and packages by name, every one of a batch in one call. |
