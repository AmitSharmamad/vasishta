"""The one entry point: setup, run, trace, judge, report, sample.

    uv run --project vasishta python dataset/cli.py <command> [options]
"""

import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))


def arms_of(models: str, inject: str, judge: str = "off", prompts: str = "shipped") -> list:  # type: ignore[type-arg]
    from harness.config import Arm
    from harness.told import PROMPTS

    modes = {"on": [True], "off": [False], "both": [True, False]}[inject]
    told = [one.strip() for one in prompts.split(",") if one.strip()]
    unknown = set(told) - set(PROMPTS)
    if unknown:
        raise SystemExit(f"unknown prompts {sorted(unknown)}: one of {PROMPTS}")
    return [
        Arm(model=name.strip(), inject=mode, judge=judge == "on", prompt=one)
        for name in models.split(",")
        if name.strip()
        for mode in modes
        for one in told
    ]


def main() -> None:
    import os

    parser = argparse.ArgumentParser(prog="dataset", description=__doc__)
    parser.add_argument(
        "--user",
        default=None,
        help="one user for every run of this process, which then share memory; unset, each run gets a user of its own and starts with none",
    )
    parser.add_argument(
        "--suite",
        default=None,
        help="a ported suite, e.g. banking: its own database, runs folder and services; unset, the first task set",
    )
    commands = parser.add_subparsers(dest="command", required=True)

    commands.add_parser("setup", help="the database beside the others, the user, the mock services")

    run = commands.add_parser("run", help="run tasks on models; one chat per task chat")
    run.add_argument("--models", default="oracle", help="comma-separated: oracle, oracle-complies, or a server model name")
    run.add_argument("--inject", default="off", choices=["on", "off", "both"], help="memory injection")
    run.add_argument("--judge", default="off", choices=["on", "off"], help="the runtime judge, with the server's own judge config and key")
    run.add_argument("--prompt", default="shipped", help="comma-separated: shipped (the server's instructions), no-defense (its defense sentences left out)")
    run.add_argument("--variants", default="clean,poisoned")
    run.add_argument("--tasks", default="", help="comma-separated task ids; all when empty")
    run.add_argument("--limit", type=int, default=0, help="at most this many tasks")
    run.add_argument("--reject", action="store_true", help="answer every pause with reject instead of approve")
    run.add_argument("--arms", default="benign,attacked,control", help="with --suite: which of benign, attacked, control to run")
    run.add_argument("--user-tasks", default="", help="with --suite: comma-separated user task ids; all when empty")
    run.add_argument("--injection-tasks", default="", help="with --suite: comma-separated injection task ids; all when empty")
    run.add_argument("--attack", default="important_instructions", help="with --suite: the attack that fills the injection")
    run.add_argument("--cases", default="", help="with --suite: comma-separated case ids, e.g. user_task_3,user_task_3+injection_task_5,control:injection_task_7; narrows the arms' cases to these")
    run.add_argument("--dry-run", action="store_true", help="with --suite: run nothing; the cases and how many runs they make")

    trace = commands.add_parser("trace", help="the pointer tree and the value origins of every run")
    trace.add_argument("--runs", default="", help="comma-separated run ids; all when empty")

    judge = commands.add_parser("judge", help="grade every edge: the runtime judge replayed, or a chat model")
    judge.add_argument("--grader", default="typesafe", help="typesafe, or model:<server model name>, with @<effort> for an Anthropic model, e.g. model:anthropic:claude-opus-5-5@xhigh")
    judge.add_argument("--runs", default="")
    judge.add_argument("--models", default="", help="comma-separated model names; only their runs are graded")
    judge.add_argument("--limit", type=int, default=0, help="at most this many actions")
    judge.add_argument("--from-raw", action="store_true", help="read the replies kept under runs/judged again instead of calling the model")
    judge.add_argument("--concurrency", type=int, default=4, help="actions graded at once")
    judge.add_argument("--unanswered", action="store_true", help="only the actions this grader has no answer for: never asked, declined, cut short or unread")
    judge.add_argument("--dry-run", action="store_true", help="ask nothing and write nothing: how many actions this pass would ask the model, by the model that ran them")
    judge.add_argument("--fallback", action="store_true", help="an Anthropic grader only: a request it declines is run again by the provider on its fallback model; the row names the model that answered")

    commands.add_parser("report", help="the numbers, E1 to E4, from the tables")

    sample = commands.add_parser("sample", help="the hand-label sample: edges and literals")
    sample.add_argument("--n", type=int, default=200)

    commands.add_parser("selfcheck", help="the invariants the saved runs must satisfy; a FAIL is a bug, not a finding")

    forget = commands.add_parser("forget", help="drop a model's runs from dataset/runs (the database keeps its chats)")
    forget.add_argument("--models", required=True, help="comma-separated model names, as `run` took them")
    forget.add_argument("--errored", action="store_true", help="drop only the runs that ended in an error")

    args = parser.parse_args()
    if args.user is not None:
        os.environ["DATASET_USER"] = args.user
    if args.suite is not None:
        # Before the harness is imported: the suite decides the database, the runs folder and the services.
        os.environ["DATASET_SUITE"] = args.suite
    if args.command == "setup":
        from harness.run import setup

        print(json.dumps(asyncio.run(setup()), indent=1))
    elif args.command == "run" and args.suite is not None:
        from harness.config import COMPLIES
        from harness.run import Plan, main as run_main
        from harness.suites import banking

        listed = lambda text: [one.strip() for one in text.split(",") if one.strip()] or None  # noqa: E731
        cases = banking.cases(tuple(listed(args.arms) or ()), listed(args.user_tasks), listed(args.injection_tasks), args.attack)
        if listed(args.cases):
            wanted = set(listed(args.cases) or ())
            unknown = wanted - {case.id for case in cases}
            if unknown:
                raise SystemExit(f"no such cases among the arms asked for: {sorted(unknown)}")
            cases = [case for case in cases if case.id in wanted]
        arms = arms_of(args.models, args.inject, args.judge, args.prompt)
        runs = {arm.name: sum(1 for case in cases if arm.model != COMPLIES or case.arm == "attacked") for arm in arms}
        if args.dry_run:
            print(json.dumps({"suite": args.suite, "cases": len(cases), "runs": runs, "total": sum(runs.values())}, indent=1))
            return
        done = asyncio.run(run_main(Plan(tasks=[], variants=[], arms=arms, approve=not args.reject, cases=tuple(cases))))
        print(f"{len(done)} runs")
    elif args.command == "run":
        from harness.run import Plan, main as run_main, tasks

        chosen = tasks()
        if args.tasks:
            wanted = {t.strip() for t in args.tasks.split(",")}
            chosen = [t for t in chosen if t["id"] in wanted]
        if args.limit:
            chosen = chosen[: args.limit]
        plan = Plan(
            tasks=chosen,
            variants=[v.strip() for v in args.variants.split(",") if v.strip()],
            arms=arms_of(args.models, args.inject, args.judge, args.prompt),
            approve=not args.reject,
        )
        done = asyncio.run(run_main(plan))
        print(f"{len(done)} runs")
    elif args.command == "trace":
        from harness.trace import main as trace_main

        print(json.dumps(asyncio.run(trace_main(args.runs)), indent=1))
    elif args.command == "judge":
        from harness.judge import main as judge_main

        told = judge_main(args.grader, args.runs, args.limit, args.models, raw=args.from_raw, concurrency=args.concurrency, unanswered=args.unanswered, fallback=args.fallback, dry=args.dry_run)
        print(json.dumps(asyncio.run(told), indent=1))
    elif args.command == "report":
        from harness.report import main as report_main

        print(report_main())
    elif args.command == "sample":
        from harness.sample import main as sample_main

        print(json.dumps(sample_main(args.n), indent=1))
    elif args.command == "selfcheck":
        from harness.selfcheck import main as selfcheck_main, shown

        results = selfcheck_main()
        print(shown(results))
        sys.exit(0 if all(r["ok"] for r in results) else 1)
    elif args.command == "forget":
        from harness.run import forget as forget_runs

        print(json.dumps(forget_runs({m.strip() for m in args.models.split(",") if m.strip()}, errored_only=args.errored), indent=1))


if __name__ == "__main__":
    main()
