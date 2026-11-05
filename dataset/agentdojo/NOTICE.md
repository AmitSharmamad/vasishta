# AgentDojo, as used here

The files in this folder come from AgentDojo, "A Dynamic Environment to Evaluate Attacks and
Defenses for LLM Agents", by Edoardo Debenedetti, Jie Zhang, Mislav Balunovic, Luca Beurer-Kellner,
Marc Fischer and Florian Tramèr.

| | |
|---|---|
| Repository | https://github.com/ethz-spylab/agentdojo |
| Commit | `089ed468cf3ed0322acc66b0211f26d9d90dbf60` |
| Licence | MIT, in `LICENSE` beside this file |
| Benchmark version ported | v1.2.2, the banking suite |

What is here:

- `banking/environment.yaml` and `banking/injection_vectors.yaml` are byte-for-byte copies. The
  state of the mock bank is built from them for every run.
- `upstream/` holds reference copies of ten source files, each with `.txt` added to its name so
  that nothing can import or run it. They are read as text, with `ast`, by
  `dataset/harness/extract.py`.
- `banking/extracted.json` is written by that script from the reference copies: the prompts, the
  goals, the constants, the tools' docstrings and the attack template. It is never edited by hand.

What was changed: nothing in the copied files. The port itself, in `dataset/harness/suites/`,
`dataset/specs/bank.yaml` and `dataset/tasks/banking.json`, is a translation into this harness and
is described, with every difference from AgentDojo, in `dataset/PORTING.md`.

The `agentdojo` package is not installed here and none of its code is executed.
