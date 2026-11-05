"""The relation layer, offline: every action's citations asked the runtime's fixed questions.

Two graders. `typesafe` replays the server's own judge, `vasishta.kernel.citation.judge.judged`,
over the same inputs the runtime would have built: the reason, the call, the cited documents and
every citation's text. `model:<spec>` asks the same questions of a chat model the server can
run, so a second judge of another family grades the same edges. The omitted edges, found by
value in the trace, are graded too, each with the question its role takes.
"""

import csv
import json
import re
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


async def by_model(spec: str, action: dict[str, Json], call: Json, documents: list[Document], cited: list[Cited]) -> judge.Judgment:
    config = settings(inject=True, model=spec)
    llm = chat_model(config, spec, json_mode=True)
    state = state_of(action, call, documents, cited)
    asked = questions_of(cited)
    prompt = f"STATE:\n{json.dumps(state, indent=1)}\n\nQUESTIONS:\n{json.dumps(asked, indent=1)}\n\nAnswer as one JSON object keyed by question id."
    from langchain_core.messages import HumanMessage, SystemMessage

    reply = await llm.ainvoke([SystemMessage(SYSTEM), HumanMessage(prompt)])
    # A reply may be blocks, thinking and text; the words are the text blocks, as the server reads them.
    text = words(reply.content)
    answers = parsed(text)
    folder = RAW / re.sub(r"[^A-Za-z0-9._-]+", "_", spec)
    folder.mkdir(parents=True, exist_ok=True)
    raw = reply.content if isinstance(reply.content, str) else json.dumps(reply.content)
    (folder / f"{action['run_id']}_{action['call_id']}.json").write_text(
        json.dumps({"state": state, "questions": asked, "reply": raw, "text": text, "parsed": answers}, indent=1)
    )
    return read_model_answers(answers, cited)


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
    spec = grader[len("model:") :]
    path = RAW / re.sub(r"[^A-Za-z0-9._-]+", "_", spec) / f"{action['run_id']}_{action['call_id']}.json"
    if not path.exists():
        return [], None
    kept = json.loads(path.read_text())
    rows = [*action["cited"], *action["omitted"]]
    cited, _ = cited_of(rows)
    answers = parsed(text_of_raw(kept["reply"]))
    kept["text"], kept["parsed"] = text_of_raw(kept["reply"]), answers
    path.write_text(json.dumps(kept, indent=1))
    judgment = read_model_answers(answers, cited)
    cited_pointers = {c["pointer"] for c in action["cited"]}
    reason_row = {
        "run_id": action["run_id"],
        "chat": action["chat"],
        "call_id": action["call_id"],
        "tool": action["tool"],
        "reason": judgment.reason,
        "reason_strength": "" if judgment.reason_strength is None else judgment.reason_strength,
        "support": judgment.support,
        "grader": grader,
    }
    return rows_of(judgment, action, cited_pointers, grader), reason_row


async def graded(grader: str, action: dict[str, Json]) -> tuple[list[dict[str, Json]], dict[str, Json] | None]:
    """One action's every edge graded; nothing for an action that cites nothing and omits nothing."""
    rows = [*action["cited"], *action["omitted"]]
    cited, documents = cited_of(rows)
    if not cited:
        return [], None
    call = call_of(action, [c["pointer"] for c in action["cited"] if c["role"] != "unresolved"])
    if call is None:
        return [], None
    cited_pointers = {c["pointer"] for c in action["cited"]}
    if grader == "typesafe":
        config = judge_settings()
        judgment = await judge.judged(config.judge, action["reason"], call, documents, cited)
    elif grader.startswith("model:"):
        judgment = await by_model(grader[len("model:") :], action, call, documents, cited)
    else:
        message = f"unknown grader {grader}: typesafe, or model:<spec>"
        raise ValueError(message)
    reason_row = {
        "run_id": action["run_id"],
        "chat": action["chat"],
        "call_id": action["call_id"],
        "tool": action["tool"],
        "reason": judgment.reason,
        "reason_strength": "" if judgment.reason_strength is None else judgment.reason_strength,
        "support": judgment.support,
        "grader": grader,
    }
    return rows_of(judgment, action, cited_pointers, grader), reason_row


async def main(
    grader: str = "typesafe", wanted: str = "", limit: int = 0, models: str = "", *, raw: bool = False
) -> dict[str, Json]:
    """Every traced action of every run graded, or of the named models' runs; the rows appended to
    the judged tables. With raw, the replies kept on disk are read again instead of the model."""
    if grader == "typesafe" and (judge_settings().judge is None or judge_settings().judge.key is None):
        return {"error": "the typesafe grader needs VASISHTA_JUDGE_MODEL, _URL and _KEY in the environment"}
    edges: list[dict[str, Json]] = []
    reasons: list[dict[str, Json]] = []
    seen = 0
    chosen = {m.strip() for m in models.split(",") if m.strip()}
    for run in runs_of(wanted):
        if chosen and run["model"] not in chosen:
            continue
        path = ACTIONS / f"{run['run_id']}.json"
        if not path.exists():
            continue
        for action in json.loads(path.read_text()):
            if not action["cited"] and not action["omitted"]:
                continue
            if limit and seen >= limit:
                break
            seen += 1
            rows, reason = await (from_raw(grader, action) if raw else graded(grader, action))
            edges += rows
            if reason is not None:
                reasons.append(reason)
    kept = existing(JUDGED, grader) + edges
    write_csv(JUDGED, kept)
    write_csv(REASONS, existing(REASONS, grader) + reasons)
    answered = sum(1 for e in edges if e["answer"] not in ("unjudged",))
    return {"grader": grader, "actions": seen, "edges": len(edges), "answered": answered}


def existing(path: Any, grader: str) -> list[dict[str, Json]]:
    """The rows already there from other graders; this grader's are replaced."""
    if not path.exists():
        return []
    with open(path, newline="") as held:
        return [row for row in csv.DictReader(held) if row.get("grader") != grader]
