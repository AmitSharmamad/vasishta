---
title: "search"
description: "Search the installed services' documentation for what you need, in your own words; hits rank by meaning."
---

## Synopsis

```
search(query, services?, offset?, limit?)
```

## Description

Search the installed services' documentation for what you need, in your own words; hits rank by meaning. A word that is the name of an installed service scopes the search to that service and is not searched for; several such words scope to any of them; a service name alone lists its operations. Name services in `services` to scope regardless of the words. Quotes, a leading minus or OR make the search literal, matching words instead of meaning: "exact phrase", -word to exclude, a OR b. Each hit is one document: its id, the service, its key, what search matched on, a score, and from your past chats how many were shown it and how many went on to use it. A document you used after a search like this one scores higher; the counts are hints, never grounds. The answer says how many match in all, how many per service, and which services it searched. Page with offset. Read a hit in full with fetch, and cite the document, document#id, in `citations` when you call the operation.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `query` | string | yes | What you need, in your own words. |
| `services` | list of string | no | Installed services to search, by name, any of them; none means every one. |
| `offset` | integer | no | How many ranked hits to skip. |
| `limit` | integer | no | How many hits, at most. |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[fetch](fetch.md), [install](install.md), [update](update.md), [uninstall](uninstall.md) · [Services](index.md)
