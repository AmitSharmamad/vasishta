"""Finding or placing a value in a body by its path, the way the vendor rows name one."""


def at(payload: object, path: str) -> object:
    """The value at the path, or None when any step is missing."""
    current = payload
    for step in path.strip("/").split("/"):
        if isinstance(current, dict):
            current = current.get(step)
        elif isinstance(current, list) and step.isdigit() and int(step) < len(current):
            current = current[int(step)]
        else:
            return None
    return current


def header(headers: dict[str, str], name: str) -> str | None:
    """The header's value by name, whatever its case on the wire."""
    wanted = name.lower()
    for key, value in headers.items():
        if key.lower() == wanted:
            return value
    return None


def place(payload: dict[str, object], path: str, value: object) -> dict[str, object]:
    """A copy of the body with the value at the path, the objects on the way made as needed."""
    steps = path.strip("/").split("/")
    placed = dict(payload)
    node = placed
    for step in steps[:-1]:
        inner = node.get(step)
        fresh: dict[str, object] = dict(inner) if isinstance(inner, dict) else {}
        node[step] = fresh
        node = fresh
    node[steps[-1]] = value
    return placed
