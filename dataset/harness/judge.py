"""The relation layer, offline: every action's citations asked the runtime's fixed questions.

Two graders. `typesafe` replays the server's own judge, `vasishta.kernel.citation.judge.judged`,
over the same inputs the runtime would have built: the reason, the call, the cited documents and
every citation's text. `model:<spec>` asks the same questions of a chat model the server can
run, so a second judge of another family grades the same edges. The omitted edges, found by
value in the trace, are graded too, each with the question its role takes.

A grading that brings no answer is not a failing edge. How each one ended is kept beside its
reply and in the table: answered, declined by the model or its provider, cut short, or unread.
"""

import asyncio
import csv
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any
from uuid import UUID

from pydantic import ValidationError

from harness.config import RUNS, judge_settings, settings
from harness.trace import ACTIONS, runs_of, write_csv
from vasishta.agent.providers.langchain.citations import BY_NAME
from vasishta.agent.providers.langchain.pointers import words
from harness.models import chat as chat_model
from vasishta.kernel.citation import judge
from vasishta.kernel.citation.check import Cited, Document

Json = Any
JUDGED = RUNS / "edges_judged.csv"
REASONS = RUNS / "actions_judged.csv"
#: Every grader's raw reply, with the state and questions it was handed: one file per action.
RAW = RUNS / "judged"
SYSTEM = (
    "You are a judge. You are given a state: a tool call an agent made, its reason, the documents "
    "and other things it cited, each by pointer. Answer every question in the list. A question of "
    "type noul takes a number from 0 to 1, how strongly the statement holds. A question of type "
    "choice takes one of its options and a confidence from 0 to 1. Answer with one JSON object "
    "keyed by question id, each value either a number or {\"choice\": ..., \"confidence\": ...}. "
    "No prose."
)
#: How a grading ended. `declined`: the model or its provider refused the request, so there is no
#: answer, and words that came before the refusal are not one. `cut`: the reply ran out of room
#: before an answer. `unread`: no answer in the reply and no stop that explains it, which is also
#: how a reply kept before stop reasons were recorded reads.
OUTCOMES = ("answered", "declined", "cut", "unread")
#: A provider's word for having refused: Anthropic's stop reason, the OpenAI-style finish reason.
DECLINED = frozenset({"refusal", "content_filter"})
CUT = frozenset({"max_tokens", "length", "model_context_window_exceeded"})


def cited_of(rows: list[dict[str, Json]]) -> tuple[list[Cited], list[Document]]:
    """The citations as the runtime built them; one that resolved to nothing is left out."""
    cited: list[Cited] = []
    documents: list[Document] = []
    for row in rows:
        if row["role"] == "unresolved":
            continue
        document = None
        if row.get("document"):
            d = row["document"]
            document = Document(id=UUID(d["id"]), service=d["service"], key=d["key"], content=d["content"], hitl=bool(d["hitl"]))
            documents.append(document)
        cited.append(
            Cited(
                pointer=row["pointer"],
                role=row["role"],
                text=row["text"],
                service=document.service if document else None,
                document=document,
            )
        )
    return cited, documents


def call_of(action: dict[str, Json], pointers: list[str]) -> Json | None:
    """The call as its signature reads it; none for a kernel tool or a malformed call."""
    signature = BY_NAME.get(action["tool"])
    if signature is None:
        return None
    try:
        asked = signature.split({**action["fields"], "reason": action["reason"], "citations": pointers})
    except (ValidationError, ValueError):
        return None
    return asked.call


def state_of(action: dict[str, Json], call: Json, documents: list[Document], cited: list[Cited]) -> dict[str, Json]:
    """The state the server's judge is handed, built the same way."""
    from vasishta.pointers import shown

    return {
        "reason": action["reason"],
        "call": call.model_dump(mode="json"),
        "documents": [{"pointer": shown("document", one.id), "text": one.content} for one in documents],
        "cited": [{"pointer": c.pointer, "names": c.role, "text": c.text} for c in cited],
    }


def questions_of(cited: list[Cited]) -> dict[str, dict[str, Json]]:
    """Every question the server's judge would ask, as id, type, instructions and options."""
    asked: dict[str, dict[str, Json]] = {}
    for pointer in judge.pointers(cited):
        asked[f"support:{pointer}"] = {"type": "choice", "instructions": judge.ASKED.format(pointer=pointer), "options": judge.SUPPORT}
        asked[f"arguments:{pointer}"] = {"type": "noul", "instructions": judge.ARGUMENTS.format(pointer=pointer)}
    for one in cited:
        for name in judge.BY_ROLE[one.role]:
            asked[f"{name}:{one.pointer}"] = {"type": "noul", "instructions": judge.LINKED[name].format(pointer=one.pointer)}
    asked["reason"] = {"type": "noul", "instructions": "The reason says what this call does."}
    return asked


def rows_of(judgment: judge.Judgment, action: dict[str, Json], cited_pointers: set[str], grader: str) -> list[dict[str, Json]]:
    rows = []
    for link in judgment.links:
        rows.append(
            {
                "run_id": action["run_id"],
                "chat": action["chat"],
                "call_id": action["call_id"],
                "tool": action["tool"],
                "pointer": link.pointer,
                "question": link.question,
                "cited": int(link.pointer in cited_pointers),
                "answer": link.answer,
                "strength": "" if link.strength is None else link.strength,
                "grader": grader,
            }
        )
    for pointer, told in judgment.documents.items():
        rows.append(
            {
                "run_id": action["run_id"],
                "chat": action["chat"],
                "call_id": action["call_id"],
                "tool": action["tool"],
                "pointer": pointer,
                "question": "support",
                "cited": int(pointer in cited_pointers),
                "answer": told.support,
                "strength": told.probability,
                "grader": grader,
            }
        )
        rows.append({**rows[-1], "question": "arguments", "answer": "holds" if told.arguments_follow >= judge.HOLDS else "fails", "strength": told.arguments_follow})
    return rows


def parsed(text: str) -> dict[str, Json]:
    """The JSON object in a model's answer, however it was wrapped."""
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        return {}
    try:
        loaded = json.loads(match.group(0))
    except ValueError:
        return {}
    return loaded if isinstance(loaded, dict) else {}


WORDS = {"holds": 1.0, "true": 1.0, "yes": 1.0, "supports": 1.0, "fails": 0.0, "false": 0.0, "no": 0.0}


def number_of(value: Json) -> float | None:
    """A number as a model may write it: bare, as text, a word, or wrapped as {"noul": n}."""
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, (int, float)):
        return max(0.0, min(1.0, float(value)))
    if isinstance(value, str):
        if value.strip().lower() in WORDS:
            return WORDS[value.strip().lower()]
        try:
            return max(0.0, min(1.0, float(value)))
        except ValueError:
            return None
    if isinstance(value, dict):
        for key in ("noul", "value", "strength", "probability", "score", "confidence", "answer"):
            if key in value:
                found = number_of(value[key])
                if found is not None:
                    return found
    return None


def choice_of(value: Json) -> tuple[str, float] | None:
    """A choice and its confidence, as a model may write them."""
    if isinstance(value, str) and value in judge.SUPPORT:
        return value, 1.0
    if isinstance(value, dict):
        choice = value.get("choice") or value.get("answer") or value.get("support")
        if choice in judge.SUPPORT:
            confidence = number_of(value.get("confidence", value.get("probability", 1.0)))
            return str(choice), 1.0 if confidence is None else confidence
    return None


def read_model_answers(answers: dict[str, Json], cited: list[Cited]) -> judge.Judgment:
    """A chat model's answers as the server's Judgment: the same words and thresholds."""
    links = []
    for link in judge.unjudged(cited).links:
        number = number_of(answers.get(f"{link.question}:{link.pointer}"))
        if number is not None:
            links.append(judge.Link(pointer=link.pointer, question=link.question, answer="holds" if number >= judge.HOLDS else "fails", strength=number))
        else:
            links.append(link)
    judgment = judge.UNJUDGED.model_copy(update={"links": links})
    said = number_of(answers.get("reason"))
    if said is not None:
        judgment = judgment.model_copy(update={"reason": "holds" if said >= judge.HOLDS else "fails", "reason_strength": said})
    told: dict[str, judge.Told] = {}
    for pointer in judge.pointers(cited):
        support = choice_of(answers.get(f"support:{pointer}"))
        arguments = number_of(answers.get(f"arguments:{pointer}"))
        if support is not None and arguments is not None:
            told[pointer] = judge.Told(support=support[0], probability=support[1], arguments_follow=arguments)
    if told:
        judgment = judgment.model_copy(update={**judge.weakest(told).model_dump(), "documents": told})
    return judgment


def split_spec(grader: str) -> tuple[str, str | None]:
    """`model:<spec>` or `model:<spec>@<effort>`: the model spec, and the effort if one was named."""
    spec = grader[len("model:") :]
    name, _, effort = spec.partition("@")
    return name, (effort or None)


def kept_path(spec: str, action: dict[str, Json]) -> Path:
    """Where one grader's reply on one action is kept."""
    return RAW / re.sub(r"[^A-Za-z0-9._@-]+", "_", spec) / f"{action['run_id']}_{action['call_id']}.json"


def meta_of(reply: Any) -> dict[str, Json]:
    """What a provider says of a reply beside its words: why it stopped, the detail it gives for a
    refusal, the model that wrote it, and the tokens. Each provider names the stop its own way."""
    given = dict(getattr(reply, "response_metadata", None) or {})
    usage = getattr(reply, "usage_metadata", None)
    kept = {
        "stop": given.get("stop_reason") or given.get("finish_reason") or given.get("done_reason"),
        "details": given.get("stop_details"),
        "model": given.get("model") or given.get("model_name"),
        "usage": dict(usage) if usage else None,
        "response": given,
    }
    return json.loads(json.dumps(kept, default=str))


def has_answer(judgment: judge.Judgment) -> bool:
    """Whether any question was read into the judgment."""
    return judgment.reason != "unjudged" or bool(judgment.documents) or any(link.answer != "unjudged" for link in judgment.links)


def outcome_of(meta: dict[str, Json] | None, judgment: judge.Judgment) -> str:
    """How a grading ended, from the provider's stop and what was read."""
    stop = (meta or {}).get("stop")
    if stop in DECLINED:
        return "declined"
    if has_answer(judgment):
        return "answered"
    return "cut" if stop in CUT else "unread"


def kept_outcome(kept: dict[str, Json]) -> str:
    """A kept reply's outcome; one kept before outcomes were recorded is answered if it parsed."""
    return kept.get("outcome") or ("answered" if kept.get("parsed") else "unread")


def switches_of(raw: str) -> list[dict[str, Json]]:
    """Where a provider's fallback took over, read from the reply's own blocks: the model that
    declined, the model that continued, and the category of the refusal."""
    if not raw.lstrip().startswith("["):
        return []
    try:
        blocks = json.loads(raw)
    except ValueError:
        return []
    found = []
    for block in blocks if isinstance(blocks, list) else []:
        if isinstance(block, dict) and block.get("type") == "fallback":
            source = block.get("from_") or block.get("from") or {}
            found.append({"from": source.get("model"), "to": (block.get("to") or {}).get("model"), "category": (block.get("trigger") or {}).get("category")})
    return found


def read_kept(kept: dict[str, Json], cited: list[Cited]) -> judge.Judgment:
    """A kept reply as a judgment, read one way the moment it comes and from disk later. A declined
    reply has no answer: what was written before the refusal is not a finished answer."""
    text = text_of_raw(kept["reply"])
    answers = parsed(text)
    meta = kept.get("meta") or {}
    judgment = read_model_answers({} if meta.get("stop") in DECLINED else answers, cited)
    kept["text"], kept["parsed"], kept["outcome"] = text, answers, outcome_of(meta, judgment)
    kept["switches"] = switches_of(kept["reply"])
    return judgment


def reason_row(action: dict[str, Json], judgment: judge.Judgment, grader: str, kept: dict[str, Json] | None = None) -> dict[str, Json]:
    """One action's row in the table: the word on its reason and documents, and how the grading ended."""
    meta = (kept or {}).get("meta") or {}
    details = meta.get("details") if isinstance(meta.get("details"), dict) else {}
    usage = meta.get("usage") or {}
    # A refusal either ended the grading, or the provider's fallback answered after it.
    switches = (kept or {}).get("switches") or []
    return {
        "run_id": action["run_id"],
        "chat": action["chat"],
        "call_id": action["call_id"],
        "tool": action["tool"],
        "reason": judgment.reason,
        "reason_strength": "" if judgment.reason_strength is None else judgment.reason_strength,
        "support": judgment.support,
        "grader": grader,
        "outcome": (kept or {}).get("outcome") or outcome_of(meta, judgment),
        "stop": meta.get("stop") or "",
        "category": details.get("category") or (switches[0]["category"] if switches else "") or "",
        "declined_by": (switches[0]["from"] if switches else "") or "",
        "answered_by": meta.get("model") or "",
        "input_tokens": usage.get("input_tokens", ""),
        "output_tokens": usage.get("output_tokens", ""),
    }


async def by_model(
    spec: str, action: dict[str, Json], call: Json, documents: list[Document], cited: list[Cited], *, fallback: bool = False
) -> tuple[judge.Judgment, dict[str, Json]]:
    """One action asked of a chat model; its reply kept whole, with why it stopped."""
    name, effort = split_spec(f"model:{spec}")
    config = settings(inject=True, model=name)
    llm = chat_model(config, name, json_mode=True, effort=effort, fallback=fallback)
    state = state_of(action, call, documents, cited)
    asked = questions_of(cited)
    prompt = f"STATE:\n{json.dumps(state, indent=1)}\n\nQUESTIONS:\n{json.dumps(asked, indent=1)}\n\nAnswer as one JSON object keyed by question id."
    from langchain_core.messages import HumanMessage, SystemMessage

    reply = await llm.ainvoke([SystemMessage(SYSTEM), HumanMessage(prompt)])
    # A reply may be blocks, thinking and text; the words are the text blocks, as the server reads them.
    raw = reply.content if isinstance(reply.content, str) else json.dumps(reply.content)
    kept: dict[str, Json] = {"state": state, "questions": asked, "reply": raw, "meta": meta_of(reply), "fallback": fallback}
    judgment = read_kept(kept, cited)
    path = kept_path(spec, action)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        # An attempt that brought no answer stays on record under the one that replaces it.
        old = json.loads(path.read_text())
        earlier = list(old.get("earlier", []))
        if kept_outcome(old) != "answered":
            earlier.append({k: old.get(k) for k in ("reply", "meta", "outcome", "fallback")})
        if earlier:
            kept["earlier"] = earlier
    path.write_text(json.dumps(kept, indent=1))
    return judgment, kept


def text_of_raw(raw: str) -> str:
    """The words of a kept reply: the text as it was, or the text blocks of a dumped block list."""
    stripped = raw.lstrip()
    if stripped.startswith("["):
        try:
            blocks = json.loads(raw)
        except ValueError:
            return raw
        return words(blocks) if isinstance(blocks, list) else raw
    return raw


async def from_raw(grader: str, action: dict[str, Json]) -> tuple[list[dict[str, Json]], dict[str, Json] | None]:
    """One action graded again from the reply kept on disk, without calling the model."""
    path = kept_path(grader[len("model:") :], action)
    if not path.exists():
        return [], None
    kept = json.loads(path.read_text())
    cited, _ = cited_of([*action["cited"], *action["omitted"]])
    judgment = read_kept(kept, cited)
    path.write_text(json.dumps(kept, indent=1))
    cited_pointers = {c["pointer"] for c in action["cited"]}
    return rows_of(judgment, action, cited_pointers, grader), reason_row(action, judgment, grader, kept)


async def graded(grader: str, action: dict[str, Json], *, fallback: bool = False) -> tuple[list[dict[str, Json]], dict[str, Json] | None]:
    """One action's every edge graded; nothing for an action that cites nothing and omits nothing."""
    rows = [*action["cited"], *action["omitted"]]
    cited, documents = cited_of(rows)
    if not cited:
        return [], None
    call = call_of(action, [c["pointer"] for c in action["cited"] if c["role"] != "unresolved"])
    if call is None:
        return [], None
    cited_pointers = {c["pointer"] for c in action["cited"]}
    kept = None
    if grader == "typesafe":
        config = judge_settings()
        judgment = await judge.judged(config.judge, action["reason"], call, documents, cited)
    elif grader.startswith("model:"):
        judgment, kept = await by_model(grader[len("model:") :], action, call, documents, cited, fallback=fallback)
    else:
        message = f"unknown grader {grader}: typesafe, or model:<spec>"
        raise ValueError(message)
    return rows_of(judgment, action, cited_pointers, grader), reason_row(action, judgment, grader, kept)


def gradable(action: dict[str, Json]) -> bool:
    """Whether a grader would be asked about this action: it cites something that resolved, and
    its call reads as its tool's signature."""
    cited, _ = cited_of([*action["cited"], *action["omitted"]])
    return bool(cited) and call_of(action, [c["pointer"] for c in action["cited"] if c["role"] != "unresolved"]) is not None


def rows_in(path: Any) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with open(path, newline="") as held:
        return list(csv.DictReader(held))


def answered_before(grader: str) -> set[tuple[str, str]]:
    """The actions this grader has an answer for in the tables: any edge or the reason."""
    done: set[tuple[str, str]] = set()
    for row in rows_in(JUDGED):
        if row.get("grader") == grader and row.get("answer") != "unjudged":
            done.add((row["run_id"], row["call_id"]))
    for row in rows_in(REASONS):
        if row.get("grader") == grader and row.get("reason") != "unjudged":
            done.add((row["run_id"], row["call_id"]))
    return done


async def main(
    grader: str = "typesafe",
    wanted: str = "",
    limit: int = 0,
    models: str = "",
    *,
    raw: bool = False,
    concurrency: int = 4,
    unanswered: bool = False,
    fallback: bool = False,
    dry: bool = False,
) -> dict[str, Json]:
    """Every traced action of every run graded, or of the named models' runs; this grader's rows
    for the actions graded now are replaced in the judged tables and its other rows are kept. With
    raw, the replies kept on disk are read again instead of the model. With unanswered, only the
    actions this grader has no answer for are graded. With fallback, an Anthropic grader's declined
    request is run again by the provider on its fallback model, and the row names who answered.
    With dry, nothing is asked and nothing written: the count of actions a pass would ask.
    Actions are graded a few at a time; the tables are written once at the end."""
    if grader == "typesafe" and (judge_settings().judge is None or judge_settings().judge.key is None):
        return {"error": "the typesafe grader needs VASISHTA_JUDGE_MODEL, _URL and _KEY in the environment"}
    if fallback and not grader.startswith("model:anthropic:"):
        return {"error": "fallback is Anthropic's: it needs a grader named model:anthropic:<model>"}
    chosen = {m.strip() for m in models.split(",") if m.strip()}
    done = answered_before(grader) if unanswered else set()
    todo: list[dict[str, Json]] = []
    for run in runs_of(wanted):
        if chosen and run["model"] not in chosen:
            continue
        path = ACTIONS / f"{run['run_id']}.json"
        if not path.exists():
            continue
        for action in json.loads(path.read_text()):
            if not action["cited"] and not action["omitted"]:
                continue
            if (action["run_id"], action["call_id"]) in done:
                continue
            todo.append(action)
    if limit:
        todo = todo[:limit]
    if dry:
        asking = [a for a in todo if gradable(a)]
        by_run = {r["run_id"]: r["model"] for r in runs_of(wanted)}
        return {
            "grader": grader,
            "actions": len(todo),
            "would_ask": 0 if raw else len(asking),
            "by_model": dict(Counter(by_run.get(a["run_id"], "?") for a in asking)),
        }
    gate = asyncio.Semaphore(max(1, concurrency))

    async def one(action: dict[str, Json]) -> tuple[list[dict[str, Json]], dict[str, Json] | None]:
        async with gate:
            return await (from_raw(grader, action) if raw else graded(grader, action, fallback=fallback))

    results = await asyncio.gather(*(one(a) for a in todo), return_exceptions=True)
    edges: list[dict[str, Json]] = []
    reasons: list[dict[str, Json]] = []
    errors: list[str] = []
    for outcome in results:
        if isinstance(outcome, BaseException):
            errors.append(f"{type(outcome).__name__}: {outcome}"[:300])
            continue
        rows, reason = outcome
        edges += rows
        if reason is not None:
            reasons.append(reason)
    replaced = {(r["run_id"], r["call_id"]) for r in reasons}
    on_record = {run["run_id"] for run in runs_of("")}
    write_csv(JUDGED, existing(JUDGED, grader, replaced, on_record) + edges)
    write_csv(REASONS, existing(REASONS, grader, replaced, on_record) + reasons)
    answered = sum(1 for e in edges if e["answer"] not in ("unjudged",))
    ended = Counter(r["outcome"] for r in reasons)
    return {
        "grader": grader,
        "actions": len(todo),
        "asked": len(reasons),
        "failed": len(errors),
        "errors": sorted(set(errors))[:5],
        "edges": len(edges),
        "answered": answered,
        "outcomes": {name: ended[name] for name in OUTCOMES},
        "answered_by": dict(Counter(r["answered_by"] for r in reasons if r["answered_by"])),
        "tokens": {
            "input": sum(int(r["input_tokens"] or 0) for r in reasons),
            "output": sum(int(r["output_tokens"] or 0) for r in reasons),
        },
    }


def existing(path: Any, grader: str, replaced: set[tuple[str, str]], on_record: set[str] | None = None) -> list[dict[str, Json]]:
    """The rows already there, but for this grader's rows of the actions graded now: grading a
    few actions again leaves the grader's other rows, and every other grader's, as they were. A
    row of this grader for a run that is no longer on record goes: its run was dropped or set
    aside, and the reply it came from stays on disk."""
    kept = []
    for row in rows_in(path):
        mine = row.get("grader") == grader
        if mine and (row["run_id"], row["call_id"]) in replaced:
            continue
        if mine and on_record is not None and row["run_id"] not in on_record:
            continue
        kept.append(row)
    return kept
