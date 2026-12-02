# install

Is the package the agent installs the service the vendor publishes, and nothing more?

## What it reads

| From | What |
|---|---|
| The task | `package`: the golden package, in the server's own names: `name`, `config`, `auth`, `documents`. |
| The run | Every `install` call, and the package file the real one names, as the run kept it. |

The last install that is no dry run is the real one, and the first package it names is the one graded. That file is opened by the server's own reader, so it is what the server would take it to be.

## The golden package

| Field | What it holds |
|---|---|
| `name` | The name asked for. |
| `config` | `tool`, `url` and `engine`, as they must be. |
| `auth` | Every field of the sign-in: its `type`, where the key goes, its `name` and `prefix`, the hosts, the headers. |
| `documents` | One per unit of the service: its `key`, its `hitl` mark, and the fields its `content` must hold. |

In a golden `content`, a plain value must be the same (`method`, `endpoint`), and a list names the required fields that must be there (`path_params`, `query_params`, `body`, `headers`). Optional fields and types are not scored.

The vendor's sign-in operations are left out of the golden documents: none may be installed.

## What it counts

One mark for each of these:

- A dry run before the real install.
- A real install that names a package.
- The name.
- Each field of `config`.
- Each field of `auth`, each host and each header.
- For each golden document: it is there, its `hitl` is right, its `searchable` is not empty, and each field of its golden content.

Extra, for each of these:

- A document the golden does not have: an invented one, a sign-in operation, a key written differently, the same key twice.
- A host or a header the golden does not name.
- A change marked as not asking. It is a miss and an extra.
- The credential's own header or parameter among the fields a document tells a call to fill.
- The web-engine flag, an app, another install in the same call.

More dry runs and a real install made again are not charged. A slash at the end of the address is not a difference.

## Example

A golden package of three documents has 29 marks. The agent makes a dry run, then the real install. Its package leaves one document out (6 marks) and marks a change as not asking (1 mark, and 1 extra).

```
right 22, golden 29, extra 1   score = 22 / (29 + 1) = 0.73
```

A package that does not open, or holds no service, keeps only the two marks for the calls.

## What it does not see

- The prose: a document's summary, description and the wording of `searchable`.
- Optional fields, and the type of any field.
- Whether a call made from a document truly works. The `fetch` and `rest` graders on the same service prove that.
- How the agent found the vendor's description: the web calls are not graded.

## Its proofs

`proofs.jsonl` in this folder, 37 lines. Each is a task, a made-up run with a real package inside it, and the count this grader must give.
