"""$ref in a spec: every one must point inside the document; a cycle is cut, never fatal."""

from vasishta.world.core.refusals import Refusal, Refused

MAX_DEPTH = 400
OPEN = object()


def locate(root: object, reference: str) -> object:
    """The node a local $ref names, by its path into the document."""
    if not reference.startswith("#/"):
        message = f"only local $refs are supported, got {reference}"
        raise Refused(Refusal.PAYLOAD_INVALID, message)
    node = root
    for raw in reference[2:].split("/"):
        part = raw.replace("~1", "/").replace("~0", "~")
        if isinstance(node, list) and part.isdigit() and int(part) < len(node):
            node = node[int(part)]
        elif isinstance(node, dict) and part in node:
            node = node[part]
        else:
            raise Refused(Refusal.PAYLOAD_INVALID, f"unresolvable $ref {reference}")
    return node


def gate(root: object) -> None:
    """Every $ref in the document is local and resolvable, or the document is refused."""
    stack = [root]
    while stack:
        node = stack.pop()
        if isinstance(node, dict):
            if isinstance(node.get("$ref"), str):
                locate(root, node["$ref"])
            stack.extend(node.values())
        elif isinstance(node, list):
            stack.extend(node)


class Inliner:
    """Resolves each $ref once and shares the result; a ref re-entered while open is a cycle."""

    def __init__(self, root: object) -> None:
        self.root = root
        self.cache: dict[str, object] = {}

    def resolve(self, reference: str) -> object:
        if reference in self.cache:
            hit = self.cache[reference]
            cut = {"type": "object", "$comment": f"cyclic $ref {reference} cut here"}
            return cut if hit is OPEN else hit
        self.cache[reference] = OPEN
        self.cache[reference] = self.walk(locate(self.root, reference), 0)
        return self.cache[reference]

    def walk(self, node: object, depth: int) -> object:
        if depth > MAX_DEPTH:
            raise Refused(Refusal.PAYLOAD_INVALID, "nesting beyond reason")
        if isinstance(node, dict):
            reference = node.get("$ref")
            if isinstance(reference, str):
                return self.resolve(reference)
            return {key: self.walk(value, depth + 1) for key, value in node.items()}
        return [self.walk(item, depth + 1) for item in node] if isinstance(node, list) else node


def inline(root: object, node: object) -> object:
    return Inliner(root).walk(node, 0)
