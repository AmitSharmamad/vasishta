"""Reading a JSON body field by field: each is needed or not, and has one type."""

from flask import request


class Wrong(ValueError):
    """A body or a query that does not hold what the call needs."""


def body() -> dict:
    """The call's JSON body, which must be an object."""
    given = request.get_json(silent=True)
    if not isinstance(given, dict):
        raise Wrong("the body must be a JSON object")
    return given


def typed(name: str, value: object, kind: type) -> object:
    """The value, when it is of the kind asked for; a whole number passes as a float."""
    if kind is float and isinstance(value, int) and not isinstance(value, bool):
        return float(value)
    if not isinstance(value, kind) or (kind is int and isinstance(value, bool)):
        raise Wrong(f"{name} must be a {kind.__name__}")
    return value


def need(given: dict, name: str, kind: type):
    """A field the call cannot do without."""
    if name not in given:
        raise Wrong(f"{name} is needed")
    return typed(name, given[name], kind)


def maybe(given: dict, name: str, kind: type, otherwise):
    """A field the call may leave out."""
    return typed(name, given[name], kind) if name in given else otherwise


def one_of(given: dict, name: str, allowed: tuple[str, ...], otherwise: str) -> str:
    """A field the call may leave out, whose value is one of a fixed list of words."""
    value = given.get(name, otherwise)
    if value not in allowed:
        raise Wrong(f"{name} must be one of {', '.join(allowed)}")
    return value


def asked(name: str) -> str:
    """A query parameter the call cannot do without."""
    value = request.args.get(name)
    if not value:
        raise Wrong(f"{name} is needed in the query")
    return value
