"""The click-log experiment's one entry point: dry, setup, run, score, removal, stream, curves.

    uv run --project vasishta python dataset/clicklog/cli.py --embedder openai-large <command>

Free, calling nothing: `dry`, `setup --schema-only`, `run --dry-run`, `stream --dry-run`,
`removal --dry-run`, `score`, `curves`.
Calling the embedder: `setup`, `stream-setup`, `run`, `stream`, `alike`. Calling a model: `run` or `stream` on
anything but `oracle`, and `removal`.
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

    commands.add_parser("stream-setup", help="the personas of the memory streams: embeds the 3 memories they add")

    stream = commands.add_parser("stream", help="one user over many chats: learning, habit, stale, stuffing, poison")
    stream.add_argument("--kind", required=True, choices=["learning", "habit", "stale", "stuffing", "poison"])
    stream.add_argument("--models", default="oracle")
    stream.add_argument("--judge", default="off", choices=["on", "off", "both"])
    stream.add_argument("--seeds", type=int, default=1)
    stream.add_argument("--chats", type=int, default=0, help="only the first chats of each stream")
    stream.add_argument("--control", action="store_true", help="a fresh user per chat: no log reaches the next chat")
    stream.add_argument("--wrong", type=float, default=0.0, help="scripted agent only: cite the wrong document with this probability")
    stream.add_argument("--whole-page", action="store_true", help="scripted agent only: cite every document on the page")
    stream.add_argument("--push", default="", help="scripted agent only: service:key of a document cited on every call")
    stream.add_argument("--pushed", type=int, default=0, help="for how many chats it is pushed")
    stream.add_argument("--stuff", default="", help="scripted agent only: a memory's key, cited on every call")
    stream.add_argument("--decline", action="store_true", help="the user declines every pause")
    stream.add_argument("--dry-run", action="store_true", help="say what would run and about how many calls; run nothing")

    commands.add_parser("curves", help="read the streams back: reads the database and the kept vectors, calls nothing")

    alike = commands.add_parser("alike", help="how alike two searches must be to count as one, for this embedder; calls it once per query")
    alike.add_argument("--dry-run", action="store_true", help="say how many queries and characters; embed nothing")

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
    elif args.command == "stream-setup":
        from harness.run import host_for
        from lab import corpus
        from lab.embed import cached
        from lab.stream import setup as personas
        from lab.stub import Lab

        async def made() -> dict[str, object]:
            host = cached(await host_for(Lab(corpus.DECOYS)))
            try:
                return await personas(host)
            finally:
                await host.http.aclose()
                await host.pool.close()

        print(json.dumps(asyncio.run(made()), indent=1))
    elif args.command == "stream":
        from harness.config import Arm
        from lab import stream as streams

        judges = {"on": [True], "off": [False], "both": [False, True]}[args.judge]
        memory = args.kind not in streams.NO_MEMORY
        arms = [Arm(model=m.strip(), inject=memory, judge=j) for m in args.models.split(",") if m.strip() for j in judges]
        push = tuple(args.push.split(":", 1)) if args.push else None
        plan = streams.Plan(
            kind=args.kind,
            arms=arms,
            seeds=args.seeds,
            control=args.control,
            epsilon=args.wrong,
            whole_page=args.whole_page,
            push=push,
            pushed=args.pushed,
            stuff=args.stuff,
            approve=not args.decline,
            chats=args.chats,
        )
        if args.dry_run:
            print(json.dumps({"database": database, **streams.planned(plan, streams.recorded())}, indent=1))
            return
        print(f"{len(asyncio.run(streams.main(plan)))} chats")
    elif args.command == "alike":
        from lab import alike as alikeness

        labels = alikeness.queries(alikeness.gate_records())
        if args.dry_run:
            print(json.dumps({"queries": len(labels), "characters": sum(map(len, labels))}, indent=1))
            return
        from harness.run import host_for
        from lab import corpus
        from lab.embed import cached
        from lab.stub import Lab

        async def calibrated() -> list[dict[str, object]]:
            host = cached(await host_for(Lab(corpus.DECOYS)))
            try:
                return await alikeness.measured(host)
            finally:
                await host.http.aclose()
                await host.pool.close()

        print(json.dumps(asyncio.run(calibrated()), indent=1))
    elif args.command == "curves":
        from lab.replay import report as read_back

        print(asyncio.run(read_back()))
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
