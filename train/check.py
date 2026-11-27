# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""A trained model's replies on the held-out runs, each written from the teacher's true history.

One line per reply, for `grade.py` to grade in the server's environment. The model reads only
the task: the instructions' turn is cut, as in training. Greedy, so a run of this repeats.
It writes with mlx-lm's own attention, which is the training's on a history with no fold; a
reply that comes after a fold is left unwritten and counted as skipped.

    HF_HUB_OFFLINE=1 train/guard.sh train/out/check.log $PY -u train/check.py \
        --data RUNS --model train/out/model
"""

import argparse
import json
import sys
import time
from pathlib import Path

from mlx import nn
from mlx_lm import load, stream_generate
from mlx_lm.tokenizer_utils import TokenizerWrapper
from sft import report
from tokenizers import Tokenizer
from units import END, START, sight, task, thoughtless, units

#: The most tokens one reply may take: over twice the teacher's longest held-out reply, 1,522
#: characters. The 512 first used cut nine long, sensible replies short (2026-11-21).
LONGEST = 1_024
#: The positions the model was trained within; a reply gets what is left of them.
POSITIONS = 8_192


def wrote(
    model: nn.Module, wrapper: TokenizerWrapper, ids: list[int], end: int, most: int
) -> list[int]:
    """The tokens the model writes after these, up to its end mark or the most it may take."""
    written: list[int] = []
    for step in stream_generate(model, wrapper, ids, max_tokens=most):
        written.append(step.token)
        if step.token == end:
            break
    return written


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True, help="the exporter's runs, one JSON per line")
    parser.add_argument("--model", required=True, help="the folder `sft.py` saved")
    args = parser.parse_args()
    model, wrapper = load(args.model)
    tokenizer = Tokenizer.from_file(str(Path(args.model) / "tokenizer.json"))
    end = tokenizer.token_to_id(END)
    rows = [json.loads(line) for line in Path(args.data).read_text().splitlines()]
    held = [row for row in rows if row["split"] == "test"]
    out = Path(args.model) / "check.jsonl"
    began = time.perf_counter()
    with out.open("w") as sink:
        for count, row in enumerate(held, 1):
            text, kept = task(*thoughtless(row["text"], [(a, b) for a, b in row["spans"]]))
            found = units(text)
            seen = dict(zip([unit.start for unit in found], sight(text, found), strict=True))
            for index, (a, _) in enumerate(kept):
                ids = tokenizer.encode(text[:a], add_special_tokens=False).ids
                room = min(LONGEST, POSITIONS - len(ids))
                # After a fold the view is no longer the whole text, and this writes with all of it.
                opened = a - len(f"{START}assistant\n")
                whole = seen[opened] == [(0, opened)]
                tokens = wrote(model, wrapper, ids, end, room) if room > 0 and whole else None
                student = (
                    None if tokens is None else tokenizer.decode(tokens, skip_special_tokens=False)
                )
                line = {"run_id": row["run_id"], "index": index, "prompt_tokens": len(ids)}
                sink.write(json.dumps({**line, "student": student}) + "\n")
            report(f"run {count}/{len(held)} {time.perf_counter() - began:.0f}s")
    report(f"wrote {out}")


if __name__ == "__main__":
    sys.exit(main())
