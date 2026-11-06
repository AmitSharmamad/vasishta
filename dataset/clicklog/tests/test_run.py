"""Resuming: a plan's runs already recorded under its label are not made again."""

from harness.config import Arm
from lab.run import pending


def test_a_resume_makes_only_the_runs_with_no_record_under_the_label() -> None:
    tasks = [{"id": "a"}, {"id": "b"}]
    arms = [Arm(model="m1", inject=True), Arm(model="m2", inject=True, judge=True)]
    records = [
        {"arm": "m1|inject=on", "task": "a", "seed": 0, "label": "gate"},
        {"arm": "m1|inject=on", "task": "b", "seed": 0, "label": "gate"},
        {"arm": "m2|inject=on|judge=on", "task": "a", "seed": 0, "label": "other"},
    ]
    left = pending(tasks, arms, 1, "gate", records)
    assert [(arm.name, seed, task["id"]) for arm, seed, task in left] == [
        ("m2|inject=on|judge=on", 0, "a"),
        ("m2|inject=on|judge=on", 0, "b"),
    ]
    assert len(pending(tasks, arms, 2, "gate", records)) == 6
