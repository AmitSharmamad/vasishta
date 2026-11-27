# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""The model run over one sequence with each stretch attending only to what it may see.

The layers, their weights and their position encoding are the model's own (mlx-lm's llama);
only the attention is taken stretch by stretch, over the keys `units.py` names, so the scores
ever held are one stretch's and what is never seen is never computed. Each layer is recomputed
in the backward pass, so a long run fits in memory.
"""

from functools import partial

import mlx.core as mx
from mlx import nn
from units import Stretch

#: A stretch ready for a layer: its tokens, the earlier ranges it reads, and who sees whom.
Seen = tuple[int, int, tuple[tuple[int, int], ...], mx.array]


def ready(stretches: list[Stretch]) -> list[Seen]:
    """Each stretch with its mask, made once for all layers: a key at or before the query."""
    out: list[Seen] = []
    for a, b, before in stretches:
        place = mx.concatenate([mx.arange(s, e) for s, e in (*before, (a, b))])
        out.append((a, b, before, place[None, :] <= mx.arange(a, b)[:, None]))
    return out


def heads(x: mx.array, count: int) -> mx.array:
    """A layer's projection split by head: (1, heads, tokens, head size)."""
    return x.reshape(1, x.shape[1], count, -1).transpose(0, 2, 1, 3)


def attended(layer: nn.Module, x: mx.array, seen: list[Seen]) -> mx.array:
    """One layer: its attention over each stretch's own keys, then its own feed-forward."""
    attention = layer.self_attn
    normed = layer.input_layernorm(x)
    queries = attention.rope(heads(attention.q_proj(normed), attention.n_heads))
    keys = attention.rope(heads(attention.k_proj(normed), attention.n_kv_heads))
    values = heads(attention.v_proj(normed), attention.n_kv_heads)
    parts = []
    for a, b, before, mask in seen:
        ranges = (*before, (a, b))
        parts.append(
            mx.fast.scaled_dot_product_attention(
                queries[:, :, a:b],
                mx.concatenate([keys[:, :, s:e] for s, e in ranges], axis=2),
                mx.concatenate([values[:, :, s:e] for s, e in ranges], axis=2),
                scale=attention.scale,
                mask=mask,
            )
        )
    joined = mx.concatenate(parts, axis=2).transpose(0, 2, 1, 3).reshape(1, x.shape[1], -1)
    after = x + attention.o_proj(joined)
    return after + layer.mlp(layer.post_attention_layernorm(after))


def again(layer: nn.Module, seen: list[Seen], weights: dict[str, object], x: mx.array) -> mx.array:
    """The layer on the weights it is handed, so the backward pass can run it once more."""
    layer.update(weights)
    return attended(layer, x, seen)


def recomputed(layer: nn.Module, x: mx.array, seen: list[Seen]) -> mx.array:
    """The layer, kept out of the graph and run again in the backward pass."""
    return mx.checkpoint(partial(again, layer, seen))(layer.trainable_parameters(), x)


def hidden(model: nn.Module, ids: mx.array, stretches: list[Stretch]) -> mx.array:
    """The last hidden state of every token, each having attended only to what it may see."""
    seen = ready(stretches)
    x = model.model.embed_tokens(ids)[None]
    for layer in model.model.layers:
        x = recomputed(layer, x, seen)
    return model.model.norm(x)[0]
