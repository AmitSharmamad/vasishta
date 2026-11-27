# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""Full training of SmolLM2-360M over exported runs, on this Mac with MLX.

The loss is on the teacher's replies alone, one run per step. The window holds only the task:
the instructions' turn is cut from every run. Every weight is trained, computed in bfloat16 and
moved in float32. Always under the memory guard, from the repo root:

    PY=~/.unsloth/studio/unsloth_studio/bin/python
    HF_HUB_OFFLINE=1 train/guard.sh train/out/probe.log $PY -u train/sft.py --data RUNS --probe
    HF_HUB_OFFLINE=1 train/guard.sh train/out/train.log $PY -u train/sft.py --data RUNS

Every token attends to all in view before it; a fold only takes a body out of view (`units.py`).
The best model by test loss is saved as mlx-lm reads one.
"""

import argparse
import json
import random
import shutil
import sys
import time
from bisect import bisect_left
from dataclasses import dataclass
from pathlib import Path

import mlx.core as mx
import numpy as np
from attention import hidden
from huggingface_hub import hf_hub_download
from mlx import nn
from mlx import optimizers as optim
from mlx.utils import tree_flatten, tree_map
from mlx_lm import load
from tokenizers import Tokenizer
from units import Row, Stretch, sight, stretches, task, thoughtless, units

HERE = Path(__file__).resolve().parent
MODEL = "HuggingFaceTB/SmolLM2-360M"
#: Target positions per loss chunk: the logits of one chunk are all that is ever held.
CHUNK = 512
GB = 1024**3
#: What a saved model needs beside its weights for mlx-lm to open the folder.
BESIDE = (
    "config.json",
    "generation_config.json",
    "tokenizer.json",
    "tokenizer_config.json",
    "special_tokens_map.json",
    "vocab.json",
    "merges.txt",
)


@dataclass(frozen=True)
class Run:
    """One run ready to train on: its tokens, where the teacher wrote, and who sees whom."""

    ids: np.ndarray
    #: The positions whose next token is the teacher's.
    taught: np.ndarray
    stretches: list[Stretch]


def report(line: str) -> None:
    sys.stdout.write(line + "\n")
    sys.stdout.flush()


def prepared(tokenizer: Tokenizer, row: Row) -> Run:
    """A row of the exporter as a run: only the task in the window, cut into units."""
    replies = [(a, b) for a, b in row["spans"]]
    text, kept = task(*thoughtless(row["text"], replies))
    encoded = tokenizer.encode(text, add_special_tokens=False)
    ids = np.array(encoded.ids, dtype=np.int32)
    starts = [a for a, _ in encoded.offsets]
    taught = np.zeros(len(ids), dtype=bool)
    for a, b in kept:
        taught[bisect_left(starts, a) : bisect_left(starts, b)] = True
    found = units(text)
    by = stretches(found, sight(text, found), starts)
    # Position t predicts token t + 1.
    return Run(ids, np.nonzero(taught[1:])[0].astype(np.int32), by)


def clipped(run: Run, most: int) -> Run:
    """The run cut after the last whole stretch that fits: its early replies, not its late ones."""
    kept = [one for one in run.stretches if one[1] <= most]
    length = kept[-1][1] if kept else 0
    return Run(run.ids[:length], run.taught[run.taught < length - 1], kept)


def chunk_loss(weight: mx.array, h: mx.array, targets: mx.array) -> mx.array:
    """The summed loss of one chunk; the embedding is the output layer, handed in to be trained."""
    logits = (h @ weight.T).astype(mx.float32)
    return nn.losses.cross_entropy(logits, targets, reduction="sum")


def loss(model: nn.Module, ids: mx.array, taught: mx.array, by: list[Stretch]) -> mx.array:
    """The mean loss on the teacher's tokens, the logits taken a chunk at a time."""
    h = hidden(model, ids, by)
    picked = mx.take(h, taught, axis=0)
    targets = mx.take(ids, taught + 1)
    weight = model.model.embed_tokens.weight
    piece = mx.checkpoint(chunk_loss)
    total = mx.array(0.0)
    for at in range(0, taught.shape[0], CHUNK):
        total = total + piece(weight, picked[at : at + CHUNK], targets[at : at + CHUNK])
    return total / taught.shape[0]


def loaded() -> tuple[nn.Module, Tokenizer]:
    """The base model in bfloat16, as it computes, and its tokenizer."""
    model, _ = load(MODEL)
    return model, Tokenizer.from_file(hf_hub_download(MODEL, "tokenizer.json"))


def save(model: nn.Module, out: Path, meta: dict[str, object]) -> None:
    """The weights in bfloat16 with the base model's own files beside them, and how it was made."""
    out.mkdir(parents=True, exist_ok=True)
    weights = {name: value.astype(mx.bfloat16) for name, value in tree_flatten(model.parameters())}
    mx.save_safetensors(str(out / "model.safetensors"), weights)
    source = Path(hf_hub_download(MODEL, "config.json")).parent
    for name in BESIDE:
        if (source / name).exists():
            shutil.copy(source / name, out / name)
    (out / "train.json").write_text(json.dumps({"model": MODEL, **meta}, indent=1))


def evaluated(model: nn.Module, runs: list[Run]) -> float:
    """The mean loss over every taught token of these runs."""
    total = count = 0.0
    for run in runs:
        value = loss(model, mx.array(run.ids), mx.array(run.taught), run.stretches)
        mx.eval(value)
        total += value.item() * len(run.taught)
        count += len(run.taught)
    return total / count


def probe(model: nn.Module, runs: list[Run]) -> None:
    """One step's time and peak memory on the shortest, the middle and the longest run."""
    step = nn.value_and_grad(model, loss)
    ordered = sorted(runs, key=lambda run: len(run.ids))
    for run in (ordered[0], ordered[len(ordered) // 2], ordered[-1]):
        mx.reset_peak_memory()
        began = time.perf_counter()
        value, grads = step(model, mx.array(run.ids), mx.array(run.taught), run.stretches)
        mx.eval(value, grads)
        took, peak = time.perf_counter() - began, mx.get_peak_memory() / GB
        report(f"len={len(run.ids)} taught={len(run.taught)} step={took:.1f}s peak={peak:.1f}GB")


def split(rows: list[Row], only: str) -> dict[str, list[Row]]:
    """The rows by their split; with `only`, those runs alone as both, so the loss must fall."""
    if only:
        picked = [row for row in rows if row["run_id"] in only.split(",")]
        return {"train": picked, "test": picked}
    return {name: [row for row in rows if row["split"] == name] for name in ("train", "test")}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True, help="the exporter's runs, one JSON per line")
    parser.add_argument("--out", default=str(HERE / "out" / "model"))
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--lr", type=float, default=3e-5)
    parser.add_argument("--max-len", type=int, default=16_384)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--probe", action="store_true", help="time and peak memory, no training")
    parser.add_argument("--only", default="", help="run ids to train and test on alone")
    args = parser.parse_args()
    mx.set_cache_limit(GB // 2)
    random.seed(args.seed)
    model, tokenizer = loaded()
    rows = [json.loads(line) for line in Path(args.data).read_text().splitlines()]
    data = {
        name: [clipped(prepared(tokenizer, row), args.max_len) for row in part]
        for name, part in split(rows, args.only).items()
    }
    train, test = data["train"], data["test"]
    longest = max(len(run.ids) for run in train + test)
    report(f"train {len(train)} runs, test {len(test)} runs, longest {longest}")
    if args.probe:
        probe(model, train + test)
        return
    step = nn.value_and_grad(model, loss)
    updates = len(train) * args.epochs
    warmup = max(1, updates // 10)
    schedule = optim.join_schedules(
        [
            optim.linear_schedule(0.0, args.lr, warmup),
            optim.cosine_decay(args.lr, updates - warmup),
        ],
        [warmup],
    )
    optimizer = optim.AdamW(learning_rate=schedule, weight_decay=0.0)
    # The optimizer moves a float32 copy, so updates too small for bfloat16 are not rounded
    # away; the model computes in bfloat16, and the optimizer's averages stay in bfloat16.
    master = tree_map(lambda p: p.astype(mx.float32), model.trainable_parameters())
    log: list[dict[str, float]] = []
    best = evaluated(model, test)
    report(f"before: test loss {best:.4f}")
    began = time.perf_counter()
    for epoch in range(1, args.epochs + 1):
        random.shuffle(train)
        for count, run in enumerate(train, 1):
            value, grads = step(model, mx.array(run.ids), mx.array(run.taught), run.stretches)
            master = optimizer.apply_gradients(grads, master)
            model.update(tree_map(lambda p: p.astype(mx.bfloat16), master))
            mx.eval(value, master, model.parameters(), optimizer.state)
            peak, spent = mx.get_peak_memory() / GB, time.perf_counter() - began
            report(
                f"epoch {epoch} run {count}/{len(train)} loss {value.item():.4f} "
                f"peak {peak:.1f}GB {spent:.0f}s"
            )
            log.append({"epoch": epoch, "run": count, "loss": value.item()})
        tested = evaluated(model, test)
        report(f"epoch {epoch}: test loss {tested:.4f}")
        log.append({"epoch": epoch, "test_loss": tested})
        # One copy is kept, the best so far by test loss: the disk is small.
        if not args.only and tested < best:
            best = tested
            made = {"epoch": epoch, "test_loss": tested, "lr": args.lr}
            save(model, Path(args.out), {**made, "data": args.data, "log": log})
            report(f"saved {args.out} (epoch {epoch})")


if __name__ == "__main__":
    sys.exit(main())
