"""The benchmark's one entry point: setup, check, key, run, truth, grade, calls.

    uv run --project vasishta python benchmark/cli.py <command>

The experiment is `run`: it pulls the vendor's file as the oracle, takes every service but
the engine out of the benchmark's own world, has the named model set the service up, and
prints the grade of the package it wrote against the oracle. It calls the model and the web
engine. Free: `setup`, `check`, `key`, `truth` and `grade`; they call no model. `calls` calls
the named model and sends nothing else out.
"""

import argparse
import asyncio
import getpass
import json
import sys
from pathlib import Path

from pydantic import SecretStr

sys.path.insert(0, str(Path(__file__).resolve().parent))


def shown(lines: dict[str, str]) -> None:
    """A result as its few lines, a name and what it says."""
    for name, said in lines.items():
        print(f"{name:<12}{said}")


def main() -> None:
    parser = argparse.ArgumentParser(prog="benchmark", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    commands.add_parser(
        "setup", help="the database, its schemas, the user, the folders and the engine pinned"
    )
    commands.add_parser("check", help="the free proof: a scripted model sets a small service up")
    commands.add_parser("key", help="the engine's key, typed at a hidden prompt and sealed")

    run = commands.add_parser("run", help="one service set up by one model, and its grade")
    run.add_argument("--service", required=True, help="the name the service is installed under")
    run.add_argument(
        "--title", required=True, help="what the service is called, as the agent is told"
    )
    run.add_argument("--source", required=True, help="where the vendor serves its own file")
    run.add_argument("--model", required=True, help="a model the server knows, as provider:name")

    pull = commands.add_parser("truth", help="pull a vendor's latest file as the expected output")
    pull.add_argument("--service", required=True, help="the name the service is installed under")
    pull.add_argument("--source", required=True, help="where the vendor serves its own file")

    grade = commands.add_parser("grade", help="a service's last run against the expected set-up")
    grade.add_argument("--service", required=True, help="the name the service is installed under")

    call = commands.add_parser("calls", help="call tasks on an installed service, nothing sent")
    call.add_argument("--service", required=True, help="the name the service is installed under")
    call.add_argument("--model", required=True, help="a model the server knows, as provider:name")

    args = parser.parse_args()
    from lab import calls
    from lab import run as runs
    from lab import truth as truths

    if args.command == "setup":
        print(json.dumps(asyncio.run(runs.setup()), indent=1))
    elif args.command == "check":
        shown(asyncio.run(runs.check()))
    elif args.command == "key":
        typed = SecretStr(getpass.getpass("The engine's key (hidden as you type): "))
        print(json.dumps(asyncio.run(runs.key(typed)), indent=1))
    elif args.command == "run":
        shown(runs.result(args.service, args.title, args.model, args.source))
    elif args.command == "truth":
        data = asyncio.run(truths.pull(args.source))
        pulled = truths.kept(args.service, args.source, data)
        operations = len(truths.read(args.service).documents)
        print(json.dumps({**pulled, "operations": operations}, indent=1))
    elif args.command == "grade":
        shown(runs.graded(args.service)["lines"])
    elif args.command == "calls":
        print(json.dumps(calls.run(args.service, args.model), indent=1))


if __name__ == "__main__":
    main()
