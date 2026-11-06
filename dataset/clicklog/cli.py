"""The click-log experiment's one entry point: dry, setup, run, score, removal.

    uv run --project vasishta python dataset/clicklog/cli.py --embedder openai-small <command>

Free, calling nothing: `dry`, `setup --schema-only`, `run --dry-run`, `removal --dry-run`, `score`.
Calling the embedder: `setup`, `run`. Calling a model: `run` on anything but `oracle`, `removal`.
"""

import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main() -> None:
    parser = argparse.ArgumentParser(prog="clicklog", description=__doc__)
    parser.add_argument("--embedder", default="local", help="local, openai-small or openai-large: one database each")
    commands = parser.add_subparsers(dest="command", required=True)

    commands.add_parser("dry", help="what an install would embed: counts and the rough token cost; embeds nothing")

    setup = commands.add_parser("setup", help="the database, then the services and memories; the second part calls the embedder")
    setup.add_argument("--schema-only", action="store_true", help="the empty database and its schemas only: no embedder call")

    run = commands.add_parser("run", help="run tasks: one chat and one fresh user per task")
    run.add_argument("--models", default="oracle", help="comma-separated: oracle, or a server model name")
    run.add_argument("--judge", default="off", choices=["on", "off", "both"], help="the runtime judge")
    run.add_argument("--suite", default="all", choices=["search", "memory", "all"])
    run.add_argument("--tasks", default="", help="comma-separated task ids; all when empty")
    run.add_argument("--limit", type=int, default=0)
    run.add_argument("--seeds", type=int, default=1)
    run.add_argument("--label", default="", help="a name for this pass: its runs get users of their own and a row of their own")
    run.add_argument("--dry-run", action="store_true", help="say what would run and about how many calls; run nothing")

    commands.add_parser("score", help="S1 and M1 from the run records; reads saved answers off the database, calls nothing")

    removal = commands.add_parser("removal", help="play sampled steps again with the cited thing removed: one model call each")
    removal.add_argument("--limit", type=int, default=0)
    removal.add_argument("--label", default="", help="only the runs of this pass")
    removal.add_argument("--judge", default="both", choices=["on", "off", "both"], help="only the runs whose judge was on, or off")
    removal.add_argument("--dry-run", action="store_true", help="say how many steps would be played; play none")

    args = parser.parse_args()
    from lab import config

    database = config.use(args.embedder)

    if args.command == "dry":
        from lab import corpus

        print(json.dumps({"database": database, **corpus.sized()}, indent=1))
    elif args.command == "setup":
        from lab.run import setup as made

        print(json.dumps(asyncio.run(made(schema_only=args.schema_only)), indent=1))
    elif args.command == "run":
        from harness.config import Arm
        from lab.run import chosen, main as run_main, planned

        judges = {"on": [True], "off": [False], "both": [False, True]}[args.judge]
        arms = [Arm(model=m.strip(), inject=True, judge=j) for m in args.models.split(",") if m.strip() for j in judges]
        tasks = chosen(args.suite, args.tasks, args.limit)
        if args.dry_run:
            print(json.dumps({"database": database, **planned(tasks, arms, args.seeds)}, indent=1))
            return
        done = asyncio.run(run_main(tasks, arms, args.seeds, label=args.label))
        print(f"{len(done)} runs")
    elif args.command == "score":
        from lab.run import answered
        from lab.score import report, runs

        asyncio.run(answered(runs()))
        print(report(runs()))
    elif args.command == "removal":
        from lab.removal import replay, replayed, samples, summary
        from lab.score import runs

        picked = [
            r
            for r in runs()
            if (not args.label or r.get("label") == args.label)
            and (args.judge == "both" or bool(r.get("judge")) == (args.judge == "on"))
        ]
        wanted = [one for one in samples(picked) if one["key"] not in replayed()]
        wanted = wanted[: args.limit] if args.limit else wanted
        if args.dry_run:
            print(json.dumps({"steps": len(wanted), "model_calls": len(wanted)}, indent=1))
            return
        print(json.dumps(summary(asyncio.run(replay(wanted))), indent=1))


if __name__ == "__main__":
    main()
