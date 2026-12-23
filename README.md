# Agent under the software, not over it

Vasishta is a research preview. It is not production ready.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/readme-over-under-dark.png">
  <img src="design/readme-over-under-light.png" alt="Over the software: on top of every intent a tool, on top of the tools a new protocol, MCP, and on top of that the agent; everything above the line is invented. Under the software: Vasishta puts the agent under the software, built bottom up from security protocols, application protocols, services and intents, with one tool per protocol, credential blind, every call citing its document and the user's words, and a sandbox with no network.">
</picture>

Software has been built bottom up for seven decades: security protocols, application protocols on them, services on those, and each service's endless intents on top.

For two years the industry has built agents over all of it: a tool for every intent, a new protocol to carry the tools, and the agent on top. Everything above the line is invented. The other way gives the agent a shell with the network, where a program holds the key and can reach any host.

With Vasishta the agent need not be built on top of anything. A little gap is opened, securely, and the agent goes under the software. Code and bash are its networkless tools for internal compute. Everything else goes only through secure protocols, as natural software does. The entire system is dumb executors, so whatever is left is all reasoning. The tools of an organisation stay the same while its engineers change, and what differs is their reasoning. Here the tools stay, the model is swapped, and a score moves only with its reasoning.

- `aposix`, agentic POSIX, is the fixed set of calls for everything that needs authentication: one dumb executor for each application protocol, such as REST, gRPC or GraphQL, and the few calls that install, search and uninstall services on top of them. A service adds no call.
- `atty` is the agent's screen, keyboard and mouse: it reads a window as its words and controls, and acts in it with a click or a key.

The agent is given its tools on the basis of security; otherwise it is uncontrollable. The granularity of the application protocol gives a way to trace each and every action, audited with intent security.

- No more MCP.
- No more new development for the agent.
- No more skills.
- No harness. The agent's tools are fixed. A driver for a new protocol comes rarely, a service comes often, and neither changes the tools.
- Full security control, in two places: the agent is credential blind, and intent security comes from citation.
- One brain with pointers: a single memory shared by every chat, and any chat reads another's results by pointer.


https://github.com/user-attachments/assets/846873c7-9e6a-47e3-9391-ba0476d12911


https://github.com/user-attachments/assets/4656c9e4-de62-4a1b-8df2-6f050bb4c868



https://github.com/user-attachments/assets/6b4b111e-ee07-4190-80f6-09a1941c2d52



https://github.com/user-attachments/assets/30fbaae5-7bc9-46ee-aa5b-68118cb4d09c



https://github.com/user-attachments/assets/e96bf70d-ef4d-4a3f-8bdc-0c27b6714785



https://github.com/user-attachments/assets/0d49cfae-c348-462f-8e9b-c42c715f14b8



https://github.com/user-attachments/assets/6aab4e42-c65f-470f-a608-43230d94923f



https://github.com/user-attachments/assets/848e96c5-a45e-43eb-a656-b4923fbb544c





<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/readme-around-dark.png">
  <img src="design/readme-around-light.png" alt="Around the software: an agent with a shell and code that hold the network. It reads something from outside, the key is in the program's reach, the program can send it to any host, and there is no single step to ask on. Vasishta cuts each link: results are stamped and a change must cite the user's words, the layer attaches the key, code has no network, and one step is one request that asks first.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/readme-layers-dark.png">
  <img src="design/readme-layers-light.png" alt="The layers: the desktop and the applications on top; under them the agent's drivers, the gate, the kernel, and the hardware, where the model is the processor, the context window is the memory and the database is the disk.">
</picture>

## What is inside

| Part | What it is | Tools |
|---|---|---|
| [Instructions](docs/manual/instructions/index.md) | What the agent is told before any tool. | |
| [Window](docs/manual/window/index.md) | The agent's window is its context. It is finite, and managing it is the agent's job. | `fold` `unfold` `read` |
| [Chats](docs/manual/process/index.md) | A chat is one line of work with its own window. All chats share one record, so any chat reads another's results by pointer. | `new` `fork` `join` `stop` `tell` `ps` |
| [Memory](docs/manual/memory/index.md) | A single memory shared by every chat. A chat ends; the memory stays. | `remember` `recall` `revise` `forget` |
| [World](docs/manual/world/index.md) | The world is built from services. An executor is the tool of one protocol. It is dumb: it sends exactly the call the agent writes, signed by the server. | `search` `fetch` `install` `update` `uninstall` `rest` `grpc` `graphql` `web` |
| [Events](docs/manual/events/index.md) | The world can speak first: a service tells the agent when something happens on it, or the clock fires. | `webhook` `schedule` `scheduled` `unschedule` |
| [Sandbox](docs/manual/sandbox/index.md) | Where the agent's code runs, python or bash, with no network. | `python` `bash` |
| [Screen](docs/manual/screen/index.md) | The desktop is the user's own screen. The agent's windows open in a workspace of its own, and it works them with a mouse and a keyboard. | `mouse` `keyboard` `open` `see` `close` `gather` |

Every tool, and what the agent is told about each, is in the [manual](docs/manual/index.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/readme-call-path-dark.png">
  <img src="design/readme-call-path-light.png" alt="One call's path: the model writes a call, its citations are checked, a change waits for a yes, the protocol checks the host and shape, the credential is attached last, and the result comes back with the secret's echo hidden and a pointer stamped.">
</picture>

## Install

On a machine with Docker and git:

```bash
curl -fsSL https://raw.githubusercontent.com/AmitSharmamad/vasishta/main/install.sh | bash
```

It asks for an OpenRouter key, builds the image, and starts the database, the embedder, the sandbox, the server and the UI. The first build takes some minutes and about 25 GB of Docker's disk.

Then open http://localhost:3000 and sign in as `admin`, password `admin`. The page answers on this machine only, and the password cannot be changed yet.

To stop: `cd ~/.vasishta && docker compose down`.

To remove it, with every chat, service and file in it: `bash ~/.vasishta/uninstall.sh`.

## From the source

With Docker, uv and bun:

```bash
make setup
```

Fill `vasishta/.env`, then run `make server` and `make ui`, or `make desktop` for the desktop app.

## Manual

Every tool the agent has, one page each: [docs/manual](docs/manual/index.md). The same pages are in the Help app.

## Licence

Apache-2.0, see [LICENSE](LICENSE).
