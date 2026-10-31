"""The rules a file must keep that ruff and mypy do not check. One finding per broken line."""

import ast
import tokenize
from dataclasses import dataclass
from pathlib import Path

FILE_LINES = 300
FUNCTION_LINES = 40
DOCSTRING_LINES = 3
COMMENT_SHARE = 0.15
ENV_READER = "config.py"
BANNED_CALLS = frozenset({"getattr", "hasattr", "setattr", "print"})
ENV_CALLS = frozenset({"os.environ", "os.getenv"})
SYNC_CALLS = frozenset(
    {
        "open",
        "time.sleep",
        "subprocess.run",
        "subprocess.check_output",
        "subprocess.Popen",
        "urllib.request.urlopen",
        "requests.get",
        "requests.post",
        "psycopg.connect",
    }
)
BANNED_WORDS = frozenset(
    {
        "rung", "law", "verdict", "taint", "provenance", "span", "lane", "channel", "budget",
        "ledger", "pager", "syscall", "evidence", "escalate", "escalation", "holder", "rota",
        "pulse", "door", "ride", "worlds", "brain", "slug", "thread", "session", "operator",
        "person", "sub", "ref", "refs", "ctx", "cfg", "utils", "helpers", "common", "misc",
        "shared", "tmp", "temp",
    }
)  # fmt: skip
VERSION_ENDINGS = frozenset({"v1", "v2", "new", "old", "legacy", "impl", "compat", "shim"})
MARKED_COMMENTS = ("type: ignore", "noqa", "# ---")
#: The pointer is formed and parsed in one module; these are the ways to do it by hand elsewhere.
#: The owner, the window module that shares its name, and the owner's own tests.
POINTER_FILES = frozenset({"pointers.py", "test_pointers.py"})
POINTER_MARKS = (
    'partition("#")',
    "partition(SEP)",
    "[:SHORT]",
    "hex[:12]",
    "replace(id::text",
    "::text, '-'",
)
OURS = ("vasishta", "tests")

Definition = ast.FunctionDef | ast.AsyncFunctionDef
Documented = ast.Module | ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef
Parents = dict[ast.AST, ast.AST]


@dataclass(frozen=True)
class Finding:
    path: Path
    line: int
    rule: str


def parts(name: str) -> list[str]:
    """Split an identifier into words, on underscores and on the start of each capital."""
    words: list[str] = []
    word = ""
    for char in name:
        if char == "_" or (char.isupper() and word and not word[-1].isupper()):
            words.append(word.lower())
            word = ""
        if char != "_":
            word += char
    words.append(word.lower())
    return [w for w in words if w]


def dotted(node: ast.expr) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return f"{dotted(node.value)}.{node.attr}"
    return ""


def parents_of(tree: ast.Module) -> Parents:
    return {child: node for node in ast.walk(tree) for child in ast.iter_child_nodes(node)}


def inside_async(node: ast.AST, parents: Parents) -> bool:
    while node in parents:
        node = parents[node]
        if isinstance(node, Definition):
            return isinstance(node, ast.AsyncFunctionDef)
    return False


def declared_names(node: ast.AST) -> list[tuple[int, str]]:
    """Every name a node declares: a def, a class, an argument, or an assignment target."""
    if isinstance(node, Definition | ast.ClassDef):
        return [(node.lineno, node.name)]
    if isinstance(node, ast.arg):
        return [(node.lineno, node.arg)]
    stored = isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store)
    return [(node.lineno, node.id)] if stored and isinstance(node, ast.Name) else []


def name_findings(path: Path, line: int, name: str, *, is_function: bool) -> list[Finding]:
    found: list[Finding] = []
    words = parts(name)
    if is_function and name.startswith("_") and name != "__init__":
        found.append(Finding(path, line, f"underscore or magic function {name}"))
    if BANNED_WORDS & set(words):
        found.append(Finding(path, line, f"banned word in {name}"))
    if words and words[-1] in VERSION_ENDINGS:
        found.append(Finding(path, line, f"version mark in {name}"))
    return found


def outside(tree: ast.Module) -> set[str]:
    """The names this module imports from packages that are not ours."""
    names: set[str] = set()
    for node in tree.body:
        if isinstance(node, ast.ImportFrom) and not str(node.module).startswith(OURS):
            names |= {alias.asname or alias.name for alias in node.names}
    return names


def required(tree: ast.Module) -> set[ast.AST]:
    """Methods of classes built on an outside class: their underscore names are the base's."""
    found: set[ast.AST] = set()
    names = outside(tree)
    for node in ast.walk(tree):
        if isinstance(node, ast.ClassDef) and any(dotted(base) in names for base in node.bases):
            found |= {child for child in node.body if isinstance(child, Definition)}
    return found


def check_names(path: Path, tree: ast.Module) -> list[Finding]:
    found: list[Finding] = []
    inherited = required(tree)
    for node in ast.walk(tree):
        is_function = isinstance(node, Definition) and node not in inherited
        for line, name in declared_names(node):
            found += name_findings(path, line, name, is_function=is_function)
        if isinstance(node, ast.Name) and node.id == "Any":
            found.append(Finding(path, node.lineno, "Any"))
    return found


def order_findings(path: Path, tree: ast.Module) -> list[Finding]:
    found: list[Finding] = []
    seen_code = False
    for statement in tree.body:
        is_import = isinstance(statement, ast.Import | ast.ImportFrom)
        is_docstring = isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Constant)
        if is_import and seen_code:
            found.append(Finding(path, statement.lineno, "import below the top"))
        seen_code = seen_code or not (is_import or is_docstring)
    return found


def import_findings(
    path: Path, node: ast.Import | ast.ImportFrom, parents: Parents
) -> list[Finding]:
    found: list[Finding] = []
    names = [alias.name for alias in node.names]
    module = node.module if isinstance(node, ast.ImportFrom) else ""
    if "re" in names or module == "re":
        found.append(Finding(path, node.lineno, "regex"))
    if "TYPE_CHECKING" in names:
        found.append(Finding(path, node.lineno, "TYPE_CHECKING"))
    if not isinstance(parents[node], ast.Module):
        found.append(Finding(path, node.lineno, "import inside a body"))
    return found


def check_imports(path: Path, tree: ast.Module, parents: Parents) -> list[Finding]:
    found = order_findings(path, tree)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import | ast.ImportFrom):
            found += import_findings(path, node, parents)
    return found


def assign_findings(path: Path, node: ast.Assign) -> list[Finding]:
    found: list[Finding] = []
    if any(isinstance(target, ast.Attribute) for target in node.targets):
        found.append(Finding(path, node.lineno, "attribute set on a module-level object"))
    if isinstance(node.value, ast.Lambda):
        found.append(Finding(path, node.lineno, "lambda at module level"))
    return found


def call_findings(path: Path, node: ast.Call, parents: Parents) -> list[Finding]:
    found: list[Finding] = []
    name = dotted(node.func)
    if name in BANNED_CALLS:
        found.append(Finding(path, node.lineno, f"{name}()"))
    if name in ENV_CALLS and path.name != ENV_READER:
        found.append(Finding(path, node.lineno, "environment read outside config.py"))
    if name in SYNC_CALLS and inside_async(node, parents):
        found.append(Finding(path, node.lineno, f"sync call {name} inside async"))
    return found


def check_calls(path: Path, tree: ast.Module, parents: Parents) -> list[Finding]:
    found: list[Finding] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Global):
            found.append(Finding(path, node.lineno, "global"))
        elif isinstance(node, ast.Assign) and isinstance(parents[node], ast.Module):
            found += assign_findings(path, node)
        elif isinstance(node, ast.Call):
            found += call_findings(path, node, parents)
    return found


def docstring_findings(path: Path, node: Documented, name: str) -> list[Finding]:
    text = ast.get_docstring(node)
    if text and text.count("\n") + 1 > DOCSTRING_LINES:
        line = 1 if isinstance(node, ast.Module) else node.lineno
        return [Finding(path, line, f"docstring over three lines on {name}")]
    return []


def function_findings(path: Path, node: Definition, parents: Parents) -> list[Finding]:
    found: list[Finding] = []
    if isinstance(parents[node], Definition):
        found.append(Finding(path, node.lineno, f"nested function {node.name}"))
    length = (node.end_lineno or node.lineno) - node.lineno + 1
    if length > FUNCTION_LINES:
        found.append(Finding(path, node.lineno, f"{node.name} is {length} lines"))
    return found


def check_sizes(path: Path, tree: ast.Module, parents: Parents) -> list[Finding]:
    found = docstring_findings(path, tree, "module")
    for node in ast.walk(tree):
        if isinstance(node, ast.ClassDef):
            found += docstring_findings(path, node, node.name)
        elif isinstance(node, Definition):
            found += docstring_findings(path, node, node.name)
            found += function_findings(path, node, parents)
    return found


def check_comments(path: Path, text: str) -> list[Finding]:
    found: list[Finding] = []
    lines = text.count("\n") + 1
    if lines > FILE_LINES:
        found.append(Finding(path, 1, f"file is {lines} lines"))
    comments = 0
    for token in tokenize.generate_tokens(iter(text.splitlines(keepends=True)).__next__):
        if token.type != tokenize.COMMENT:
            continue
        comments += 1
        if any(mark in token.string for mark in MARKED_COMMENTS):
            found.append(Finding(path, token.start[0], f"comment {token.string.strip()}"))
    if lines and comments / lines > COMMENT_SHARE:
        found.append(Finding(path, 1, f"{comments} comments in {lines} lines"))
    return found


def check_pointers(path: Path, text: str) -> list[Finding]:
    """Outside the owner, no line forms or parses a pointer by hand."""
    if path.name in POINTER_FILES or path.parent.name == "lint":
        return []
    return [
        Finding(path, number, f"pointer handled by hand: {mark}")
        for number, line in enumerate(text.splitlines(), start=1)
        for mark in POINTER_MARKS
        if mark in line
    ]


def check(path: Path) -> list[Finding]:
    text = path.read_text()
    tree = ast.parse(text)
    parents = parents_of(tree)
    return (
        check_names(path, tree)
        + check_imports(path, tree, parents)
        + check_calls(path, tree, parents)
        + check_sizes(path, tree, parents)
        + check_comments(path, text)
        + check_pointers(path, text)
    )


def check_tree(root: Path) -> list[Finding]:
    return [finding for path in sorted(root.rglob("*.py")) for finding in check(path)]
