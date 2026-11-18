"""The rules experiment's one entry point: run.

    uv run --project vasishta python dataset/rules/cli.py run

It calls no model and no judge: the scripted agent plays every move on the mock services, in
this process. The embedder it calls is the local one, and code runs in the server's sandbox.
"""

import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main() -> None:
    parser = argparse.ArgumentParser(prog="rules", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    run = commands.add_parser("run", help="try every built rule: its move and its twin")
    run.add_argument("--rules", default="", help="comma-separated ids; every built rule when empty")

    args = parser.parse_args()
    if args.command == "run":
        from lab.run import main as run_main, said

        wanted = [one.strip() for one in args.rules.split(",") if one.strip()]
        print(said(asyncio.run(run_main(wanted))))


if __name__ == "__main__":
    main()
