---
title: "install"
description: "Install services from specs you author in this chat, or update installed ones: a list of name and file, one tool for all; give every service of a batch in one call."
---

## Synopsis

```
install(specs?, packages?, tool?, dry_run?)
```

## Description

Install services from specs you author in this chat, or update installed ones: a list of name and file, one tool for all; give every service of a batch in one call. Write the spec with python under $OUT and give the /files path it comes back as. For rest, the spec is an OpenAPI 3.1 document you author from whatever the vendor publishes (an OpenAPI or Swagger file of any version, a discovery document, the API reference pages), with the real API origin in `servers` and the vendor's auth in `components.securitySchemes`; the spec is indexed as written, so each operation's summary, description, parameters and request body are what search finds. For grpc, the spec is a JSON object of url, version, auth and descriptors: url the real origin, as 'https://api.example.com:443'; version a string; auth one of {'type': 'public'}, {'type': 'key', 'place': 'header', 'name': 'authorization', 'prefix': 'Bearer'}, {'type': 'basic'}, or {'type': 'oauth', 'grant': 'authorization_code', 'token_url': ..., 'authorize_url': ..., 'scopes': [...]}; descriptors the vendor's .proto files compiled in python with grpc_tools.protoc.main(['protoc', '-I<folder>', '-I' + grpc_tools.__path__[0] + '/_proto', '--include_imports', '--include_source_info', '--descriptor_set_out=<out>', '<file>.proto']), the file it writes as base64; each method's comment is what search finds. For graphql, the spec is a JSON object of url, version, auth and schema: url the one address calls are posted to, as 'https://api.example.com/graphql'; version a string; auth one of {'type': 'public'}, {'type': 'key', 'place': 'header', 'name': 'authorization', 'prefix': 'Bearer'}, {'type': 'basic'}, or {'type': 'oauth', 'grant': 'authorization_code', 'token_url': ..., 'authorize_url': ..., 'scopes': [...]}; schema the vendor's .graphql file as text, or the object with __schema that its API answers to the full introspection query, descriptions included; each operation's description is what search finds. For cli, the spec is a JSON object of version, commands, and one of pip or binary: commands a list of name and usage, each usage a plain line of how to run it with bash; pip a list of Python packages, run as 'python -m <module>'; binary the url of a Linux aarch64 program or of a .tar.gz or .zip that holds one, its sha256, the command it runs as, and member, its path inside the archive; the program is fetched once and runs in the sandbox with no network. Or install .agent packages by their /files paths: each a zip whose manifest.json names it (name, version, description) and holds a service (a service/ file of config, auth and documents), an app (entry under app/, opens, default_for), or both. dry_run checks everything and writes nothing; a real install asks the user once for the batch. The reply is a row per install: installed, or refused with the reason.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `specs` | list of Spec | no | Services from specs, one entry each, reached by tool. |
| `packages` | list of string | no | The /files paths of .agent packages; each names itself in its manifest. |
| `tool` | string or null | no | How the specs are reached: one of rest, grpc, graphql, cli. |
| `dry_run` | boolean | no |  |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: no
- Its result is untrusted: no
- Wakes the agent later: no

## See also

[search](search.md), [fetch](fetch.md), [update](update.md), [uninstall](uninstall.md) · [Services](index.md)
