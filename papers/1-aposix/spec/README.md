# The aposix spec

Thirteen pages in the Unix manual's form, written as one grammar. `spec(7)` holds the whole grammar; every page after it refines one line of it, over the terms already defined. A production uses only terms above it; a description may point forward by page, never by a new term; every list is closed. Section numbers as in Unix: 5 a declared format, 7 an overview, 3 what a call returns. Nothing here names a model, an agent or a framework; the kernel and memory are papers 2 and 3.

| Page | Defines | Over |
|---|---|---|
| [spec(7)](spec.7.md) | the order of every term; the counts | — |
| [actor(7)](actor.7.md) | actor, agent, user, world := noun \| surface, edge, say | — |
| [atty(7)](atty.7.md) | thing, frame, action with `out()`, executor, push with `in()`, head, look | actor |
| [interrupt(7)](interrupt.7.md) | the seven kinds: message, resolve, install, uninstall; webhook, timer, advanced | actor, head |
| [verdict(7)](verdict.7.md) | allow \| wait \| deny | action, thing, executor |
| [hold(7)](hold.7.md) | hold; resolution := continue \| refuse \| perform | wait, frame, head, resolve |
| [errno(3)](errno.3.md) | the eight names | thing, deny, hold |
| [piece(5)](piece.5.md) | name, shape, `hitl` | noun, verdict |
| [control(5)](control.5.md) | id, role, kind | surface, frame, verdict |
| [declaration(5)](declaration.5.md) | config, auth, allowed_hosts, allowed_headers | noun, piece, protocol |
| [protocol(7)](protocol.7.md) | protocol, client; the traits | executor, noun, surface |
| [aposix(7)](aposix.7.md) | aposix: atty without `in()` | noun, protocol, verdict, hold, errno |
| [runtime(7)](runtime.7.md) | runtime, as what conforms | every term |

The check is the two right-hand columns: a page defines only what is in "Defines" and uses nothing that is not in "Over" or defined in a row above it.

## What the grammar changed from the first draft

| Was | Is | Why |
|---|---|---|
| `wait` blocked the agent until the head advanced, and was also a verdict | the read is gone; the world interrupt `advanced` does its job | one term, one meaning |
| gate(7): run \| refuse(errno) \| hold | verdict(7): allow \| wait \| deny | one enum, the same on a piece and a control; `refuse` is only ever the user's resolution |
| `hitl` true \| false on a piece | `verdict` on a piece; `hitl` is its two-valued spelling | closes the open question below |
| the hold described in piece(5), gate(7) and atty(7) | hold(7), once; three places point to it | one handshake |
| EAGAIN in atty(7) only | in errno(3)'s closed list | the list was not closed |

## Where it is in the code today

| Page | Code |
|---|---|
| actor(7) | nowhere as such: the user is `user_id` on every row; the world is `vasishta/world/` |
| atty(7), control(5) | the packaged app pages under `apps/*/app/`, their window in `frontend/src/components/os/window.tsx`, and `apps/bridge.ts`, today a channel from the app to the agent's tools only |
| interrupt(7) | message and resolve: `vasishta/agent/http/chat.py`; webhook: `agent/http/webhooks.py`, `world/protocols/webhook/`; timer: `agent/http/timers.py`, `agent/tools/world/schedule.py`; install, uninstall: the agent's own held calls, `agent/tools/world/{install,uninstall}.py` |
| verdict(7) | `vasishta/agent/tools/signature.py`, `traits.py` (`confirms`), the `pauses()` middleware in `providers/langchain/tools.py` |
| hold(7) | `http/tools.py` (a dict in memory), LangGraph `interrupt()` in `providers/langchain/tools.py` and `signin.py` |
| errno(3) | `vasishta/world/core/refusals.py` |
| piece(5), declaration(5) | `apps/*/service/service.json` (`config`, `documents`, `auth`), `apps/*/manifest.json` |
| protocol(7) | `vasishta/agent/tools/world/{rest,fetch,search,bash,python,webhook,schedule}.py`, each with its `TRAITS` |
| aposix(7) | all of the above |
| runtime(7) | `vasishta/agent/http/credentials.py`, `http/tools.py`, the middleware in `providers/langchain/` |

## What the code still lacks to conform

| Spec says | Code today |
|---|---|
| a verdict on every piece; absent means wait | pieces carry no verdict; `confirms` is per protocol, per call shape; no deny |
| the hold survives the agent and the runtime restarting | `http/tools.py` holds direct calls in a dict in memory |
| the hold is uncatchable | the chat's hold is LangGraph's `interrupt()`, catchable by a node |
| perform on any held action | approve / reject only; perform exists at sign-in alone |
| install and uninstall are the user's interrupts | they are the agent's calls, held by `confirms`, approved by the user |
| `in()`: a surface paints a stream of frames; `advanced` interrupts the agent | apps paint to the DOM; the agent has no frame and no such interrupt |
| `out()`: the agent's action lands on a control under its verdict | no `look`, `mouse`, `keyboard`; no verdicts on controls; the bridge carries only the app's own calls |
| a conformance suite: each `ERRORS` line as a test | none |

## Closed

- A piece's `hitl` and a control's verdict are one enum, `allow | wait | deny`; `hitl` true / false spells wait / allow.
