---
title: "rest"
description: "Call an installed REST service by name."
---

## Synopsis

```
rest(service, method, endpoint, path_params?, query_params?, body?, headers?)
```

## Description

Call an installed REST service by name. Returns the response as it came, for every status: status, reason, url, elapsed_ms, headers, body. A binary, oversized or cut body is kept as a file and `file` names it. Hosts are bound and credentials attached on the server; never send a URL or a credential.

## Fields

| Field | Type | Needed | What it is |
|---|---|---|---|
| `service` | string | yes | The installed service to call, by name. |
| `method` | string | yes |  |
| `endpoint` | string | yes | A path starting with '/', with placeholders like '/users/{id}'. Never a URL. |
| `path_params` | object | no | One value per placeholder in the endpoint. |
| `query_params` | object | no |  |
| `body` | object or list of JsonValue or null | no | An object, or an array, as the contract shapes it; sent as the Content-Type header says: JSON by default, form fields, or multipart text parts. Leave it out for GET and HEAD. |
| `headers` | object | no | Extra headers. Content-Type always passes; other names only when the service allows them. Credentials are attached on the server. |

## Behaviour

- Asks the user first: by the call
- Reads: by the call
- Sends out: yes
- Its result is untrusted: yes
- Wakes the agent later: no

## See also

[grpc](grpc.md), [graphql](graphql.md) · [Calling](index.md)
