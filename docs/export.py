"""The Manual: every tool and every part of the prompt, written out from the code as Markdown.

Run from vasishta/: `uv run python ../docs/export.py`. It empties docs/manual and writes it
again, so nothing in it is written by hand: each tool's name, description, fields and traits,
and each part of what the model is told, word for word.
"""

import json
import shutil
from pathlib import Path

from pydantic import BaseModel

from vasishta.agent.tools.computer_use import opens
from vasishta.agent.tools.kernel import fold, fork, join, new, ps, read, stop, tell, unfold
from vasishta.agent.tools.signature import SIGNATURES
from vasishta.agent.tools.traits import Traits

MANUAL = Path(__file__).parent / "manual"
AGENT = Path(__file__).parents[1] / "vasishta" / "src" / "vasishta" / "agent"
INSTRUCTIONS = AGENT / "instructions.md"

#: The parts in the order the prompt tells them, under the part of the agent each belongs to.
SECTIONS = (
    ("Instructions", ("instructions",)),
    ("Kernel", ("window", "process", "memory")),
    ("World", ("world", "events", "sandbox")),
    ("Computer use", ("screen",)),
)
#: The parts of instructions.md that hold their own words, not a tool part's.
GLOBAL = ("identity", "security", "interrupts", "tone")
#: A part's title where its file's name is not what it is about.
TITLES = {"process": "Chats"}
#: The tools each tool part of the prompt is about, in the order its page lists them.
PARTS = {
    "window": ("fold", "unfold", "read"),
    "process": ("new", "fork", "join", "stop", "tell", "ps"),
    "memory": ("remember", "recall", "revise", "forget"),
    "world": ("search", "fetch", "install", "update", "uninstall", "rest", "grpc", "graphql", "web"),
    "events": ("webhook", "schedule", "scheduled", "unschedule"),
    "sandbox": ("python", "bash"),
    "screen": ("mouse", "keyboard", "open", "see", "close", "gather"),
}
#: The kernel tools the model is given beside SIGNATURES, bound in providers/langchain.
KERNEL = (
    (fold.NAME, fold.DESCRIPTION, fold.FoldCall),
    (unfold.NAME, unfold.DESCRIPTION, unfold.UnfoldCall),
    (read.NAME, read.DESCRIPTION, read.ReadCall),
    (new.NAME, new.DESCRIPTION, new.NewCall),
    (fork.NAME, fork.DESCRIPTION, fork.ForkCall),
    (join.NAME, join.DESCRIPTION, join.JoinCall),
    (stop.NAME, stop.DESCRIPTION, stop.StopCall),
    (tell.NAME, tell.DESCRIPTION, tell.TellCall),
    (ps.NAME, ps.DESCRIPTION, ps.PsCall),
)


class Tool(BaseModel):
    """One tool as the model is given it."""

    name: str
    description: str
    call: type[BaseModel]
    traits: Traits | None


class Part(BaseModel):
    """One part of the prompt: its file's name, its words, and the tools it names."""

    name: str
    text: str
    tools: list[str]


def tools() -> dict[str, Tool]:
    given = [Tool(name=s.name, description=s.description, call=s.call, traits=s.traits) for s in SIGNATURES]
    given += [Tool(name=n, description=d, call=c, traits=None) for n, d, c in KERNEL]
    # Open is bound in providers/langchain too, but is a computer use tool with traits of its own.
    given.append(Tool(name=opens.NAME, description=opens.DESCRIPTION, call=opens.OpenCall, traits=opens.TRAITS))
    return {t.name: t for t in given}


def parts() -> dict[str, Part]:
    """Every tool part from its file beside its tools, with the tools PARTS gives it."""
    found = {}
    for file in AGENT.glob("tools/*/*.md"):
        text = file.read_text().strip()
        head, _, last = text.rpartition("\n")
        if last.startswith("tools:"):
            text = head
        found[file.stem] = Part(name=file.stem, text=text.strip(), tools=list(PARTS[file.stem]))
    return found


def told(name: str) -> str:
    """A part of instructions.md that holds its own words, from its heading to the next."""
    _, _, rest = INSTRUCTIONS.read_text().partition(f"# {name}\n")
    return rest.partition("\n# ")[0].strip()


def first(text: str) -> str:
    return text.split(". ")[0].removesuffix(".") + "."


def page(title: str, description: str, body: str) -> str:
    head = f"---\ntitle: {json.dumps(title)}\ndescription: {json.dumps(description)}\n---\n\n"
    return head + body.strip() + "\n"


def kind(field: dict[str, object]) -> str:
    """A field's type in plain words, from its JSON schema."""
    if "anyOf" in field:
        options = field["anyOf"]
        assert isinstance(options, list)
        return " or ".join(kind(o) for o in options)
    if "$ref" in field:
        return str(field["$ref"]).rpartition("/")[2]
    if field.get("type") == "array":
        items = field.get("items", {})
        assert isinstance(items, dict)
        return f"list of {kind(items)}"
    return str(field.get("type", "object"))


def fields(tool: Tool) -> str:
    schema = tool.call.model_json_schema()
    needed = set(schema.get("required", []))
    rows = [
        f"| `{name}` | {kind(field)} | {'yes' if name in needed else 'no'} | {field.get('description', '')} |"
        for name, field in schema.get("properties", {}).items()
    ]
    if not rows:
        return "Takes nothing but its reason."
    return "| Field | Type | Needed | What it is |\n|---|---|---|---|\n" + "\n".join(rows)


def answer(value: object) -> str:
    """A trait as the reader asks it: yes, no, always, never, or by the call; none is never."""
    if value is None:
        return "never"
    if isinstance(value, bool):
        return "yes" if value else "no"
    name = getattr(value, "__name__", "")
    return name if name in ("always", "never") else "by the call"


def behaviour(tool: Tool) -> str:
    if tool.traits is None:
        return "A kernel tool: it works inside the agent and touches nothing outside."
    t = tool.traits
    # A call that cites a document asks first when that document says so (its hitl).
    asks = "when a document it cites asks first" if t.confirms is None and t.cites else answer(t.confirms)
    return "\n".join(
        (
            f"- Asks the user first: {asks}",
            f"- Reads: {answer(t.reads)}",
            f"- Sends out: {answer(t.sends_out)}",
            f"- Its result is untrusted: {answer(t.untrusted)}",
            f"- Wakes the agent later: {answer(t.wakes)}",
        )
    )


def synopsis(tool: Tool) -> str:
    schema = tool.call.model_json_schema()
    needed = set(schema.get("required", []))
    named = [n if n in needed else f"{n}?" for n in schema.get("properties", {})]
    return f"{tool.name}({', '.join(named)})"


def tool_page(tool: Tool, part: str, others: list[str]) -> str:
    also = ", ".join(f"[{n}]({n}.md)" for n in others)
    body = (
        f"## Synopsis\n\n```\n{synopsis(tool)}\n```\n\n"
        f"## Description\n\n{tool.description}\n\n"
        f"## Fields\n\n{fields(tool)}\n\n"
        f"## Behaviour\n\n{behaviour(tool)}\n\n"
        f"## See also\n\n{also + ' · ' if also else ''}[{title(part)}](index.md)\n"
    )
    return page(tool.name, first(tool.description), body)


def title(name: str) -> str:
    return TITLES.get(name, name.capitalize())


def table(names: list[str], known: dict[str, Tool], folder: str) -> str:
    rows = [f"| [{n}]({folder}{n}.md) | {first(known[n].description)} |" for n in names]
    return "| Tool | What it does |\n|---|---|\n" + "\n".join(rows)


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def export() -> None:
    known = tools()
    found = parts()
    shutil.rmtree(MANUAL, ignore_errors=True)
    order: list[str] = ["index"]
    for section, names in SECTIONS:
        order += [f"---{section}---", *names]
    write(MANUAL / "meta.json", json.dumps({"title": "Manual", "pages": order}, indent=2) + "\n")
    folder = MANUAL / "instructions"
    write(folder / "meta.json", json.dumps({"pages": list(GLOBAL)}, indent=2) + "\n")
    lines = "\n".join(f"- [{title(n)}]({n}.md)" for n in GLOBAL)
    write(folder / "index.md", page("Instructions", "What the agent is told before any tool.", lines))
    for name in GLOBAL:
        write(folder / f"{name}.md", page(title(name), "What the agent is told.", told(name)))
    for _, names in SECTIONS[1:]:
        for name in names:
            part = found[name]
            folder = MANUAL / name
            write(folder / "meta.json", json.dumps({"pages": part.tools}, indent=2) + "\n")
            body = f"## What the agent is told\n\n{part.text}\n\n## Tools\n\n{table(part.tools, known, '')}"
            write(folder / "index.md", page(title(name), f"Tools: {', '.join(part.tools)}.", body))
            for tool in part.tools:
                others = [n for n in part.tools if n != tool]
                write(folder / f"{tool}.md", tool_page(known[tool], name, others))
    rows = "\n".join(
        f"| [{n}]({p}/{n}.md) | {first(known[n].description)} |"
        for p in [name for _, names in SECTIONS[1:] for name in names]
        for n in found[p].tools
    )
    index = (
        "Every tool the agent has and what it is told about each, in its own words, "
        "taken from the code each time the manual is made.\n\n"
        f"## Tools A to Z\n\n| Tool | What it does |\n|---|---|\n"
        + "\n".join(sorted(rows.split("\n")))
    )
    write(MANUAL / "index.md", page("Manual", "Every tool the agent has, and what it is told.", index))


export()
