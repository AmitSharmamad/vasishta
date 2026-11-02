# The aposix spec

Six pages in the Unix manual's form — one page each, `ERRORS` as the security contract, `CONFORMING TO` as the conformance class. Section numbers as in Unix: 5 is a declared format, 7 an overview, 3 what a call returns. Nothing here names a model, an agent or a framework; atty, the kernel and memory are not here.

| Page | Is |
|---|---|
| [aposix(7)](aposix.7.md) | the standard: nouns, verbs, protocols, gate, runtime; by construction; non-claims |
| [declaration(5)](declaration.5.md) | what a noun declares: config, pieces, auth |
| [piece(5)](piece.5.md) | the verbs: name, shape, `hitl` |
| [protocol(7)](protocol.7.md) | the only way a noun is reached; dumb executor, security in its code; traits |
| [gate(7)](gate.7.md) | the verdict on every call: run, refuse, hold |
| [errno(3)](errno.3.md) | the closed list of refusals |

## Where it is in the code today

| Page | Code |
|---|---|
| declaration(5) | `apps/*/service/service.json` (`config`, `pieces`, `auth`), `apps/*/manifest.json` |
| piece(5) | the `pieces` of a `service.json` |
| protocol(7) | `vasishta/agent/tools/world/{rest,fetch,search,bash,python,webhook,schedule}.py`, each with its `TRAITS` |
| gate(7) | `vasishta/agent/tools/signature.py`, `traits.py`; the citation and injection judges in `vasishta/kernel/` |
| errno(3) | `vasishta/world/core/refusals.py` |
| runtime (aposix(7), CONFORMING TO) | `vasishta/agent/http/credentials.py`, `http/tools.py`, the HITL middleware in `providers/langchain/tools.py` |

## What the code still lacks to conform

| Spec says | Code today |
|---|---|
| `hitl` on every piece; absent means true | pieces carry no `hitl`; `confirms` is per protocol, per call shape |
| the hold survives the agent and the runtime restarting | `http/tools.py` holds direct calls in a dict in memory |
| the hold is uncatchable | the chat's hold is LangGraph's `interrupt()`, catchable by a node |
| the human may perform the held call and supply the result | approve / reject only |
| a conformance suite: each `ERRORS` line as a test | none |
