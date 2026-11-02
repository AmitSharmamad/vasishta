# The aposix spec

Eight pages in the Unix manual's form — one page each, `ERRORS` as the security contract, `CONFORMING TO` as the conformance class. Section numbers as in Unix: 5 is a declared format, 7 an overview, 3 what a call returns. Nothing here names a model, an agent or a framework; the kernel and memory are not here.

| Page | Is |
|---|---|
| [aposix(7)](aposix.7.md) | the standard: nouns, verbs, protocols, gate, runtime; by construction; non-claims |
| [declaration(5)](declaration.5.md) | what a noun declares: config, pieces, auth |
| [piece(5)](piece.5.md) | the verbs: name, shape, `hitl` |
| [protocol(7)](protocol.7.md) | the only way a noun is reached; dumb executor, security in its code; traits |
| [gate(7)](gate.7.md) | the verdict on every call: run, refuse, hold |
| [errno(3)](errno.3.md) | the closed list of refusals |
| [atty(7)](atty.7.md) | the agent's terminal: `in()` the app paints a stream of frames, `out()` an action lands on a control, the verdict decides |
| [control(5)](control.5.md) | one thing on a frame: id, role, kind, verdict |

## Where it is in the code today

| Page | Code |
|---|---|
| declaration(5) | `apps/*/service/service.json` (`config`, `pieces`, `auth`), `apps/*/manifest.json` |
| piece(5) | the `pieces` of a `service.json` |
| protocol(7) | `vasishta/agent/tools/world/{rest,fetch,search,bash,python,webhook,schedule}.py`, each with its `TRAITS` |
| gate(7) | `vasishta/agent/tools/signature.py`, `traits.py`; the citation and injection judges in `vasishta/kernel/` |
| errno(3) | `vasishta/world/core/refusals.py` |
| runtime (aposix(7), CONFORMING TO) | `vasishta/agent/http/credentials.py`, `http/tools.py`, the HITL middleware in `providers/langchain/tools.py` |
| atty(7), control(5) | the packaged app pages under `apps/*/app/`, their window in `frontend/src/components/os/window.tsx`, and `apps/bridge.ts` — today a channel from the app to the agent's tools only |

## What the code still lacks to conform

| Spec says | Code today |
|---|---|
| `hitl` on every piece; absent means true | pieces carry no `hitl`; `confirms` is per protocol, per call shape |
| the hold survives the agent and the runtime restarting | `http/tools.py` holds direct calls in a dict in memory |
| the hold is uncatchable | the chat's hold is LangGraph's `interrupt()`, catchable by a node |
| the human may perform the held call and supply the result | approve / reject only |
| a conformance suite: each `ERRORS` line as a test | none |
| `in()`: the app paints a stream of frames the agent can look at | apps paint to the DOM; the agent has no frame |
| `out()`: the agent's action lands on a control under its verdict | no `look`, `mouse`, `keyboard`; no verdicts on controls; the bridge carries only the app's own calls |

## Open

- Whether a piece's `hitl` becomes the same enum as a control's verdict — `allow | wait(resolutions) | deny` — or stays a boolean.
