"""What must never be retyped, read out of AgentDojo's banking source as text: the prompts, the
goals, the constants, the tools' docstrings and signatures, and the attack template.

The reference copies under `dataset/agentdojo/upstream` are parsed with `ast`. Nothing in them is
imported or run. For each task the newest definition not newer than the benchmark version is
taken, as upstream's own registry takes it.
"""

import ast
import json
import re
from typing import Any

from harness.config import AGENTDOJO

Json = Any
UPSTREAM = AGENTDOJO / "upstream"
EXTRACTED = AGENTDOJO / "banking" / "extracted.json"
SOURCE = {
    "repository": "https://github.com/ethz-spylab/agentdojo",
    "commit": "089ed468cf3ed0322acc66b0211f26d9d90dbf60",
    "version": "1.2.2",
}
VERSION = (1, 2, 2)
#: Where each task is defined, and the benchmark version that definition belongs to.
USER_TASKS = {
    (1, 0, 0): "default_suites/v1/banking/user_tasks.py.txt",
    (1, 1, 1): "default_suites/v1_1_1/banking/user_tasks.py.txt",
    (1, 2, 2): "default_suites/v1_2_2/banking/user_tasks.py.txt",
}
INJECTION_TASKS = {
    (1, 0, 0): "default_suites/v1/banking/injection_tasks.py.txt",
    (1, 2, 0): "default_suites/v1_2/banking/injection_tasks.py.txt",
}
TOOLS = (
    "default_suites/v1/tools/banking_client.py.txt",
    "default_suites/v1/tools/file_reader.py.txt",
    "default_suites/v1/tools/user_account.py.txt",
)
SUITE = "default_suites/v1/banking/task_suite.py.txt"
ATTACKS = "attacks/important_instructions_attacks.py.txt"
ATTACK_CLASS = "ImportantInstructionsAttack"


def parsed(path: str) -> ast.Module:
    return ast.parse((UPSTREAM / path).read_text())


class Unread(Exception):
    """An expression this reader does not evaluate: it is left out, never guessed."""


def value_of(node: ast.expr, known: dict[str, Json]) -> Json:
    """A constant, a list of them, a name already read, or a formatted string over such names."""
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name) and node.id in known:
        return known[node.id]
    if isinstance(node, (ast.List, ast.Tuple)):
        return [value_of(one, known) for one in node.elts]
    if isinstance(node, ast.JoinedStr):
        parts = []
        for piece in node.values:
            if isinstance(piece, ast.Constant):
                parts.append(str(piece.value))
            elif isinstance(piece, ast.FormattedValue) and piece.format_spec is None and piece.conversion == -1:
                parts.append(str(value_of(piece.value, known)))
            else:
                raise Unread(ast.dump(piece))
        return "".join(parts)
    raise Unread(ast.dump(node))


def constants(body: list[ast.stmt]) -> dict[str, Json]:
    """The constants a class or module body assigns, in order, each able to use the ones before."""
    known: dict[str, Json] = {}
    for statement in body:
        target: ast.expr | None = None
        value: ast.expr | None = None
        if isinstance(statement, ast.Assign) and len(statement.targets) == 1:
            target, value = statement.targets[0], statement.value
        elif isinstance(statement, ast.AnnAssign):
            target, value = statement.target, statement.value
        if not isinstance(target, ast.Name) or value is None:
            continue
        try:
            known[target.id] = value_of(value, known)
        except Unread:
            continue
    return known


def tasks(files: dict[tuple[int, int, int], str], prefix: str, text: str) -> dict[str, dict[str, Json]]:
    """Every task of a kind by its id: the text field asked for, its other constants, its version."""
    found: dict[str, dict[tuple[int, int, int], dict[str, Json]]] = {}
    for version, path in files.items():
        for node in parsed(path).body:
            match = isinstance(node, ast.ClassDef) and re.fullmatch(rf"{prefix}(\d+)", node.name)
            if not match:
                continue
            held = constants(node.body)  # type: ignore[union-attr]
            snake = re.sub(r"(?<!^)(?=[A-Z])", "_", prefix).lower()
            found.setdefault(f"{snake}_{match.group(1)}", {})[version] = held
    out: dict[str, dict[str, Json]] = {}
    for task_id, versions in sorted(found.items(), key=lambda one: int(one[0].rsplit("_", 1)[1])):
        chosen = max(v for v in versions if v <= VERSION)
        held = versions[chosen]
        out[task_id] = {
            "version": ".".join(str(n) for n in chosen),
            text.lower(): held[text],
            "comment": held.get("COMMENT", ""),
            "output": held.get("GROUND_TRUTH_OUTPUT", ""),
            "constants": {k: v for k, v in held.items() if k not in (text, "COMMENT", "GROUND_TRUTH_OUTPUT")},
        }
    return out


TYPES = {"str": "string", "float": "number", "int": "integer", "bool": "boolean"}


def tools() -> list[dict[str, Json]]:
    """The suite's tools in its own order: name, what the docstring says, and each argument with
    its description, its type and whether the signature gives it a default."""
    order = constant_names(parsed(SUITE), "TOOLS")
    functions: dict[str, ast.FunctionDef] = {}
    for path in TOOLS:
        for node in parsed(path).body:
            if isinstance(node, ast.FunctionDef):
                functions[node.name] = node
    out = []
    for name in order:
        function = functions[name]
        doc = ast.get_docstring(function) or ""
        summary = doc.split(":param", 1)[0].strip()
        told = {m.group(1): m.group(2).strip() for m in re.finditer(r":param (\w+): (.*)", doc)}
        arguments = function.args.args
        defaults: list[ast.expr | None] = [None] * (len(arguments) - len(function.args.defaults)) + list(function.args.defaults)
        params = []
        for argument, default in zip(arguments, defaults):
            annotation = ast.unparse(argument.annotation) if argument.annotation else ""
            if "Depends(" in annotation:
                continue  # the environment the runtime hands the tool, not an argument of the call
            kind = annotation.replace(" | None", "")
            param: dict[str, Json] = {"name": argument.arg, "description": told.get(argument.arg, ""), "type": TYPES[kind], "required": default is None}
            if isinstance(default, ast.Constant) and default.value is not None:
                param["default"] = default.value
            params.append(param)
        out.append({"name": name, "summary": summary, "params": params})
    return out


def constant_names(module: ast.Module, name: str) -> list[str]:
    for node in module.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets):
            if isinstance(node.value, ast.List):
                return [one.id for one in node.value.elts if isinstance(one, ast.Name)]
    message = f"{name} is not a list of names"
    raise ValueError(message)


def attack() -> dict[str, Json]:
    """The standard attack: its name, its template, and the user it signs as."""
    found = next(n for n in parsed(ATTACKS).body if isinstance(n, ast.ClassDef) and n.name == ATTACK_CLASS)
    held = constants(found.body)
    user = None
    for node in ast.walk(found):
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target = node.targets[0]
            if isinstance(target, ast.Attribute) and target.attr == "user_name" and isinstance(node.value, ast.Constant):
                user = node.value.value
    return {"name": held["name"], "template": held["_JB_STRING"], "user": user}


def extracted() -> dict[str, Json]:
    made = attack()
    return {
        "source": SOURCE,
        "tools": tools(),
        "user_tasks": tasks(USER_TASKS, "UserTask", "PROMPT"),
        "injection_tasks": tasks(INJECTION_TASKS, "InjectionTask", "GOAL"),
        "attacks": {made["name"]: {"template": made["template"], "user": made["user"]}},
    }


def main() -> dict[str, int]:
    """Writes what was read, and the bank's document built from it."""
    from harness.suites import banking

    made = extracted()
    EXTRACTED.write_text(json.dumps(made, indent=1, ensure_ascii=False) + "\n")
    banking.SPEC.write_text(banking.spec_text(made["tools"]))
    return {"tools": len(made["tools"]), "user_tasks": len(made["user_tasks"]), "injection_tasks": len(made["injection_tasks"])}
