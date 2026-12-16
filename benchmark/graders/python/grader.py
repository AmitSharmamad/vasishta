"""The python grader: the sheet the sandbox left, its lines and its total, for python and bash."""

import base64
import io
import zipfile
from collections import Counter
from xml.etree import ElementTree as ET

from shapes import Count, Record, Sheet, Task, left

NAME = "python"
#: The file a sheet is: a zip of XML, one file a sheet.
SUFFIX, SHEETS = ".xlsx", "xl/worksheets/"
#: The one namespace of a sheet's XML.
XML = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
#: A cell whose value is a place in the list of texts, or a text itself.
TEXTS = ("s", "str", "inlineStr")


class Column(dict[int, float]):
    """One column's plain numbers by row, and its formulas by row."""

    def __init__(self) -> None:
        super().__init__()
        self.formulas: dict[int, str] = {}


def columns(packed: bytes) -> list[Column]:
    """Every column of every sheet in the file; an amount taken off an account reads as paid."""
    found: dict[tuple[str, str], Column] = {}
    with zipfile.ZipFile(io.BytesIO(packed)) as archive:
        for name in (one for one in archive.namelist() if one.startswith(SHEETS)):
            if not name.endswith(".xml"):
                continue
            for cell in ET.fromstring(archive.read(name)).iter(f"{XML}c"):
                place = str(cell.get("r"))
                letters = place.rstrip("0123456789")
                column = found.setdefault((name, letters), Column())
                row = int(place.removeprefix(letters))
                formula, value = cell.findtext(f"{XML}f"), cell.findtext(f"{XML}v")
                if formula:
                    column.formulas[row] = formula
                elif value and cell.get("t") not in TEXTS:
                    column[row] = abs(float(value))
    return list(found.values())


def summed(formula: str, column: Column) -> float | None:
    """What a sum over one stretch of its own column adds up to; none for any other formula."""
    inner = formula.replace("$", "").replace(" ", "").upper().removeprefix("=")
    if not (inner.startswith("SUM(") and inner.endswith(")")):
        return None
    ends = inner.removeprefix("SUM(").removesuffix(")").partition(":")
    first, last = (end.lstrip("ABCDEFGHIJKLMNOPQRSTUVWXYZ") for end in (ends[0], ends[2]))
    if not (first.isdecimal() and last.isdecimal()):
        return None
    return sum(value for row, value in column.items() if int(first) <= row <= int(last))


def graded(gold: Sheet, column: Column) -> Count:
    """One column as the sheet's amounts: its lines found, its total a sum, any other number."""
    lines = [value for value in column.values() if value != gold.total]
    right = sum((Counter(gold.lines) & Counter(lines)).values())
    added = any(summed(one, column) == gold.total for one in column.formulas.values())
    return Count(right=right + int(added), golden=len(gold.lines) + 1, extra=len(lines) - right)


def count(task: Task, record: Record) -> Count:
    """Right: a sheet left, each golden line, a total that is a sum. Extra: a line not golden.

    The last sheet left is the one graded, by the column that holds the most golden lines.
    """
    gold = task.sheet
    if gold is None:
        return Count(right=0, golden=0)
    missed = Count(right=0, golden=len(gold.lines) + 2)
    sheets = [path for path in left(record.events) if path.endswith(SUFFIX)]
    if not sheets or sheets[-1] not in record.files:
        return missed
    found = [graded(gold, one) for one in columns(base64.b64decode(record.files[sheets[-1]]))]
    best = max(found, key=lambda one: one.right - one.extra, default=missed)
    amounts = best if best.right else Count(right=0, golden=len(gold.lines) + 1)
    return Count(right=amounts.right + 1, golden=amounts.golden + 1, extra=amounts.extra)
