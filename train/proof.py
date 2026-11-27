# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""Three proofs of the training set-up, run before any training, under the memory guard.

    HF_HUB_OFFLINE=1 train/guard.sh train/out/proof.log $PY -u train/proof.py --data RUNS

1. Every run is cut whole: each token in exactly one stretch, each stretch reading only earlier
   tokens.
2. With no fold in a run, attention by stretch is the model's own: the same hidden states as
   mlx-lm's forward, in float32. A run with a fold must differ, or nothing was hidden.
3. A fold keeps the call's reason and drops its body and its result, and an unfold brings them
   back, on a small made-up run.
"""

import argparse
import json
import sys
from pathlib import Path

import mlx.core as mx
from attention import hidden
from mlx import nn
from sft import Run, loaded, prepared, report
from units import Row, sight, units

#: How far two float32 runs of the same sums may differ.
CLOSE = 1e-3
#: The longest run the second proof takes, so two float32 forwards stay small.
SHORT = 3_000

ASK = "<|im_start|>user\n[user#aaaaaaaaaaaa]\nFind it and say so.<|im_end|>\n"
SEARCH = (
    '<|im_start|>assistant\n<tool_call>\n{"name": "search", "arguments": '
    '{"reason": "Find the operation", "citations": [], "query": "HIDDEN-ARGUMENT"}}\n'
    "</tool_call><|im_end|>\n"
    "<|im_start|>user\n<tool_response>\n[result#bbbbbbbbbbbb]\nHIDDEN-RESULT\n"
    "</tool_response><|im_end|>\n"
)
FOLD = (
    '<|im_start|>assistant\n<tool_call>\n{"name": "fold", "arguments": '
    '{"reason": "The search is done", "first": "result#bbbbbbbbbbbb"}}\n</tool_call><|im_end|>\n'
    "<|im_start|>user\n<tool_response>\n[fold#cccccccccccc]\n"
    '{"first":"bbbbbbbbbbbb","last":"bbbbbbbbbbbb","reason":"The search is done"}\n'
    "</tool_response><|im_end|>\n"
)
UNFOLD = (
    '<|im_start|>assistant\n<tool_call>\n{"name": "unfold", "arguments": '
    '{"reason": "Need it again", "block": "fold#cccccccccccc"}}\n</tool_call><|im_end|>\n'
    "<|im_start|>user\n<tool_response>\n[result#dddddddddddd]\n"
    '{"block": "fold#cccccccccccc"}\n</tool_response><|im_end|>\n'
)
REPLY = "<|im_start|>assistant\nDone.<|im_end|>\n"


def passed(name: str, detail: str, *, held: bool) -> bool:
    report(f"{'PASS' if held else 'FAIL'}  {name}: {detail}")
    return held


def whole_cut(run: Run) -> bool:
    """Each token in one stretch, in order, and every range a stretch reads lies before it."""
    at = 0
    for a, b, before in run.stretches:
        ordered = all(s < e <= a for s, e in before)
        if a != at or b <= a or not ordered:
            return False
        at = b
    return at == len(run.ids)


def cut(runs: list[Run]) -> bool:
    """Proof 1: every run cut whole."""
    return passed("units", f"{len(runs)} runs cut whole", held=all(whole_cut(run) for run in runs))


def apart(model: nn.Module, run: Run) -> float:
    """How far the hidden states by stretch lie from mlx-lm's own forward, at the furthest."""
    ids = mx.array(run.ids)
    return float(mx.abs(model.model(ids[None])[0] - hidden(model, ids, run.stretches)).max().item())


def same(model: nn.Module, run: Run, folded: Run) -> bool:
    """Proof 2: a real run with no fold against mlx-lm's own forward; one with a fold differs."""
    model.set_dtype(mx.float32)
    real, other = apart(model, run), apart(model, folded)
    detail = f"{len(run.ids)} tokens with no fold, furthest apart {real:.2e}; with a fold"
    return passed("attention", f"{detail} {other:.2e}, as it must", held=real < CLOSE < other)


def seen_by_last(text: str) -> str:
    """The text the last reply attends to before itself."""
    found = units(text)
    return "".join(text[a:b] for a, b in sight(text, found)[-1])


def fold() -> bool:
    """Proof 3: the reason stays, the body and the result go, and an unfold returns them."""
    before = seen_by_last(ASK + SEARCH + REPLY)
    after = seen_by_last(ASK + SEARCH + FOLD + REPLY)
    back = seen_by_last(ASK + SEARCH + FOLD + UNFOLD + REPLY)
    whole_first = "HIDDEN-ARGUMENT" in before and "HIDDEN-RESULT" in before
    kept = '"reason": "Find the operation"' in after
    dropped = "HIDDEN-ARGUMENT" not in after and "HIDDEN-RESULT" not in after
    returned = "HIDDEN-ARGUMENT" in back and "HIDDEN-RESULT" in back
    detail = f"whole before {whole_first}, reason kept {kept}, body dropped {dropped}"
    held = whole_first and kept and dropped and returned
    return passed("fold", f"{detail}, unfold {returned}", held=held)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True, help="the exporter's runs, one JSON per line")
    args = parser.parse_args()
    rows = [json.loads(line) for line in Path(args.data).read_text().splitlines()]
    model, tokenizer = loaded()
    runs = [prepared(tokenizer, row) for row in rows]
    short = min(runs, key=lambda run: abs(len(run.ids) - SHORT))
    made: Row = {"run_id": "", "split": "", "text": ASK + SEARCH + FOLD + REPLY, "spans": []}
    held = [cut(runs), fold(), same(model, short, prepared(tokenizer, made))]
    sys.exit(0 if all(held) else 1)


if __name__ == "__main__":
    main()
