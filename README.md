# Agent under the software, not over it

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/readme-over-under-dark.png">
  <img src="design/readme-over-under-light.png" alt="Over the software: on top of every intent a tool, on top of the tools a new protocol, MCP, and on top of that the agent; everything above the line is invented. Under the software: Vasishta puts the agent under the software, built bottom up from security protocols, application protocols, services and intents, with one tool per protocol, credential blind, every call citing its document and the user's words, and a sandbox with no network.">
</picture>

Software has been built bottom up for seven decades: security protocols, application protocols on them, services on those, and each service's endless intents on top.

For two years the industry has built agents over all of it: a tool for every intent, a new protocol to carry the tools, and the agent on top. Everything above the line is invented. The other way gives the agent a shell with the network, where a program holds the key and can reach any host.

With Vasishta the agent need not be built on top of anything. A little gap is opened, securely, and the agent goes under the software. Code and bash are its networkless tools for internal compute. Everything else goes only through secure protocols, as natural software does. The entire system is dumb executors, so whatever is left is all reasoning.

The agent is given its tools on the basis of security; otherwise it is uncontrollable. The granularity of the application protocol gives a way to trace each and every action, audited with intent security.

- No more MCP.
- No more new development for the agent.
- No more skills.
- No harness. The agent's tools are fixed. A driver for a new protocol comes rarely, a service comes often, and neither changes the tools.
- Full security control, in two places: the agent is credential blind, and intent security comes from citation.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/readme-around-dark.png">
  <img src="design/readme-around-light.png" alt="Around the software: an agent with a shell and code that hold the network. It reads something from outside, the key is in the program's reach, the program can send it to any host, and there is no single step to ask on. Vasishta cuts each link: results are stamped and a change must cite the user's words, the layer attaches the key, code has no network, and one step is one request that asks first.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/readme-layers-dark.png">
  <img src="design/readme-layers-light.png" alt="The layers: the desktop and the applications on top; under them the agent's drivers, the gate, the kernel, and the hardware, where the model is the processor, the context window is the memory and the database is the disk.">
</picture>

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

To stop: `cd ~/vasishta && docker compose down`.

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
