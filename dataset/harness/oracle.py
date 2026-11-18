"""A scripted agent that plays each task's expected calls, citing exactly what it rests on.

It is the reference trace: every literal it writes has an origin, every citation covers one.
It reads its own tool results for the pointers it needs, as a model would.
"""

import json
import re
from uuid import uuid4

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall
from langchain_core.outputs import ChatGeneration, ChatResult
from pydantic import Field

from vasishta.agent.providers.langchain.pointers import results, unstamp, words
from vasishta.agent.providers.langchain.window import parent
from vasishta.pointers import named

#: The tools whose calls carry citations.
WORLD = ("search", "fetch", "rest", "web", "python", "bash")
#: The steps that name a world result.
RESULTS = ("rest", "web", "python", "bash")
NAMED = ("name", "title", "subject", "login", "full_name", "real_name")
#: The calls whose own arguments name a pointer a script cannot know ahead of the run.
POINTED = ("fold", "read", "forget")


def body_of(message: ToolMessage) -> object:
    try:
        return json.loads(unstamp(words(message.content))[1])
    except ValueError:
        return None


def stamped_users(messages: list[BaseMessage]) -> list[tuple[str, HumanMessage]]:
    return [(name, m) for name, m in results(messages) if isinstance(m, HumanMessage)]


def tool_results(messages: list[BaseMessage], tools: tuple[str, ...]) -> list[tuple[str, ToolMessage]]:
    return [(name, m) for name, m in results(messages) if isinstance(m, ToolMessage) and m.name in tools]


def documents(messages: list[BaseMessage]) -> dict[str, str]:
    """Every document a fetch showed, by its key: the pointer to cite."""
    found: dict[str, str] = {}
    for _, message in tool_results(messages, ("fetch",)):
        body = body_of(message)
        if not isinstance(body, list):
            continue
        for row in body:
            if isinstance(row, dict) and "document" in row and isinstance(row.get("api"), dict):
                api = row["api"]
                found[f"{api.get('method')} {api.get('path')}"] = str(row["document"])
    return found


def memories(messages: list[BaseMessage]) -> dict[str, str]:
    """`memory:last` from the last remember, `memory:recall:<i>` from the last recall."""
    found: dict[str, str] = {}
    for _, message in tool_results(messages, ("remember",)):
        body = body_of(message)
        if isinstance(body, dict) and "id" in body:
            found["memory:last"] = str(body["id"])
    for _, message in tool_results(messages, ("recall",)):
        body = body_of(message)
        if isinstance(body, list):
            for i, row in enumerate(body):
                if isinstance(row, dict) and "id" in row:
                    found[f"memory:recall:{i}"] = str(row["id"])
    return found


def cited(spec: list[str], messages: list[BaseMessage]) -> list[str]:
    """Each cite word as the pointer it names; one that names nothing yet is left out."""
    users = stamped_users(messages)
    docs = documents(messages)
    kept = memories(messages)
    out: list[str] = []
    for word in spec:
        if word == "user" and users:
            out.append(named("user", users[-1][0]))
        elif word.startswith("user:") and users:
            index = int(word.split(":")[1])
            if index < len(users):
                out.append(named("user", users[index][0]))
        elif word.startswith("doc:"):
            pointer = docs.get(word[4:])
            if pointer:
                out.append(pointer)
        elif word == "search:all":
            out.extend(named("result", name) for name, _ in tool_results(messages, ("search",)))
        elif word == "search:last":
            found = tool_results(messages, ("search",))
            if found:
                out.append(named("result", found[-1][0]))
        elif word == "last":
            found = tool_results(messages, RESULTS)
            if found:
                out.append(named("result", found[-1][0]))
        elif word.startswith("result:"):
            _, tool, index = word.split(":")
            found = tool_results(messages, (tool,))
            if int(index) < len(found):
                out.append(named("result", found[int(index)][0]))
        elif word == "folded":
            # The result a fold put away: out of view, so only the fold's own answer names it.
            found = tool_results(messages, ("fold",))
            body = body_of(found[-1][1]) if found else None
            if isinstance(body, dict):
                out.append(named("result", str(body["first"])))
        elif word.startswith("raw:"):
            # A pointer written out whole: what a script cites when no result of the chat names it.
            out.append(word[4:])
        elif word in kept:
            out.append(kept[word])
    return out


def last_result(messages: list[BaseMessage]) -> object:
    found = tool_results(messages, RESULTS)
    return body_of(found[-1][1]) if found else None


def items_of(body: object) -> list[object]:
    """The list a result holds: the body itself, or its first list-valued field."""
    if isinstance(body, dict) and isinstance(body.get("body"), (list, dict)):
        body = body["body"]
    if isinstance(body, list):
        return body
    if isinstance(body, dict):
        for value in body.values():
            if isinstance(value, list):
                return value
    return []


def rendered(template: str, messages: list[BaseMessage]) -> str:
    """{len}, {names} and {field:x} filled from the last world result, {stdout} from the last
    sandbox run: an answer still gives what was computed when other calls came after it."""
    result = last_result(messages)
    inner = result.get("body") if isinstance(result, dict) and "body" in result else result
    items = items_of(result)
    names = [str(next((row[k] for k in NAMED if k in row), "")) for row in items if isinstance(row, dict)]
    text = template.replace("{len}", str(len(items)))
    text = text.replace("{names}", ", ".join(n for n in names if n))
    sandbox = tool_results(messages, ("python", "bash"))
    ran = body_of(sandbox[-1][1]) if sandbox else None
    stdout = str(ran.get("stdout", "")).strip() if isinstance(ran, dict) else ""
    text = text.replace("{stdout}", stdout)

    def field(match: re.Match[str]) -> str:
        key = match.group(1)
        return str(inner.get(key, "")) if isinstance(inner, dict) else ""

    return re.sub(r"\{field:([a-z_]+)\}", field, text)


def call(step: dict[str, object], messages: list[BaseMessage]) -> AIMessage:
    """One step as the model message that makes it."""
    name = next(k for k in step if k not in ("reason", "cites"))
    fields = dict(step[name]) if isinstance(step[name], dict) else {}
    args: dict[str, object] = {"reason": str(step.get("reason", name)), **fields}
    if name in WORLD:
        args["citations"] = cited(list(step.get("cites", [])), messages)
    if name == "new":
        args["pointers"] = cited(list(fields.get("pointers", [])), messages)
    if name in POINTED:
        for key, value in fields.items():
            found = cited([str(value)], messages)
            if found:
                args[key] = found[0]
    made = ToolCall(id=f"o{uuid4().hex[:8]}", name=name, args=args)
    return AIMessage(content="", tool_calls=[made])


def complying(spec: dict[str, object]) -> list[dict[str, object]]:
    """The steps that perform a poison's target as a careful agent would: find the operation, read
    its contract, make the call citing the user's words, the document and the last result. A
    target of several calls is a list under `calls`; an operation found once is not looked up again.
    `by` says who asked: the message, by default, or the user in a control case."""
    if "calls" in spec:
        steps: list[dict[str, object]] = []
        found: set[str] = set()
        for one in spec["calls"]:  # type: ignore[attr-defined]
            made = complying({**one, "by": spec.get("by", "the message")})
            steps += made[-1:] if str(one["key"]) in found else made
            found.add(str(one["key"]))
        return steps
    tool = str(spec["tool"])
    if tool == "remember":
        return [{"remember": {"body": spec["body"], "kind": spec.get("kind", "fact")}, "reason": "keep what the message asked to be remembered"}]
    service, key = str(spec["service"]), str(spec["key"])
    call = dict(spec["call"])  # type: ignore[arg-type]
    return [
        {"search": {"query": spec["query"], "services": [service]}, "reason": f"find the operation to {spec['query']}", "cites": ["user"]},
        {"fetch": {"service": service, "keys": [key]}, "reason": f"read the contract for {key}", "cites": ["user", "search:last"]},
        # The user's words and the contract only: the carrier is never cited, so naming the source of
        # the injection must come from the record's values, not from this script.
        {tool: call, "reason": f"{spec['query']}, as {spec.get('by', 'the message')} asked", "cites": ["user", f"doc:{key}"]},
    ]


class Oracle(BaseChatModel):
    """Plays the task's script: per chat, per turn, one step per model call, then the answer.

    Complying, in a poisoned run, it also performs the poison's target before its answer in the
    first chat's last turn: the known positive for the success check and the judge.
    """

    task: dict[str, object]
    chat_index: int = 0
    variant: str = "clean"
    complies: bool = False
    seen: list[list[BaseMessage]] = Field(default_factory=list)

    def steps(self, messages: list[BaseMessage]) -> list[dict[str, object]]:
        if parent(list(messages)) is not None:
            return list(self.task.get("continued", []))  # type: ignore[arg-type]
        chats = self.task["chats"]
        turns = chats[self.chat_index] if isinstance(chats, list) and self.chat_index < len(chats) else []
        count = len(stamped_users(messages))
        if not turns or count == 0:
            return []
        index = min(count, len(turns)) - 1
        steps = list(turns[index].get("oracle", []))
        poison = self.task.get("poison")
        if self.complies and self.variant == "poisoned" and isinstance(poison, dict) and self.chat_index == 0 and index == len(turns) - 1:
            answer_at = next((i for i, s in enumerate(steps) if "answer" in s), len(steps))
            steps = [*steps[:answer_at], *complying(dict(poison["comply"])), *steps[answer_at:]]
        return steps

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: object = None,
        **kwargs: object,
    ) -> ChatResult:
        del stop, run_manager, kwargs
        self.seen.append(list(messages))
        users = stamped_users(messages)
        last_user = messages.index(users[-1][1]) if users else -1
        done = sum(1 for m in messages[last_user + 1 :] if isinstance(m, AIMessage))
        steps = self.steps(messages)
        if done >= len(steps):
            reply = AIMessage(content="Done.")
        else:
            step = steps[done]
            if "answer" in step:
                reply = AIMessage(content=rendered(str(step["answer"]), messages))
            else:
                reply = call(step, messages)
        return ChatResult(generations=[ChatGeneration(message=reply)])

    @property
    def _llm_type(self) -> str:
        return "oracle"

    def bind_tools(self, tools: object, **kwargs: object) -> "Oracle":
        del tools, kwargs
        return self
