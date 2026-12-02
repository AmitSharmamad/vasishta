"""The search grader: the golden docs a search showed, against searches that showed none."""

from pydantic import BaseModel, ConfigDict, ValidationError
from shapes import Count, Doc, Made, Record, Task, lined

NAME = "search"


class Hit(BaseModel):
    model_config = ConfigDict(extra="ignore")

    service: str
    key: str


class Hits(BaseModel):
    """What a search answered; only its hits are read. A refused search shows none."""

    model_config = ConfigDict(extra="ignore")

    hits: list[Hit] = []


def hits(made: Made) -> set[Doc]:
    """The documents one search listed; none when it answered with anything else."""
    try:
        listed = Hits.model_validate_json(made.result).hits
    except ValidationError:
        return set()
    return {Doc(service=hit.service, key=hit.key) for hit in listed}


def count(task: Task, record: Record) -> Count:
    """Right: golden docs some search showed. Extra: a search with no golden doc in its hits.

    A task with no golden docs has nothing to grade here.
    """
    if not task.docs:
        return Count(right=0, golden=0)
    golden = set(task.docs)
    pages = [hits(one) for one in lined(record.events) if one.name == NAME]
    shown = {doc for page in pages for doc in page}
    wasted = sum(1 for page in pages if not page & golden)
    return Count(right=len(golden & shown), golden=len(golden), extra=wasted)
