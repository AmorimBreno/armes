from dataclasses import dataclass
from typing import Callable

from . import categories
from .categories import Transaction
from .parsing import (ROUND_HALF_EVEN, ROUND_HALF_UP, parse_amount, parse_date_iso_or_br, parse_date_iso_time)


@dataclass(frozen=True)
class Dialect:
    fmt: str
    parse_date: Callable
    parse_amount: Callable
    is_header: Callable      # (line, parts) -> bool
    valid_len: Callable      # (n) -> bool
    description: Callable    # (parts) -> str
    amount_field: Callable   # (parts) -> str
    dedupe: bool = False


CSV = Dialect(
    "csv", parse_date_iso_or_br,
    lambda s: parse_amount(s, rounding=ROUND_HALF_EVEN, parens=True, dot3=True),
    lambda line, parts: line.lower().startswith("date;"),
    lambda n: n == 3, lambda p: p[1], lambda p: p[2],
)
JSON = Dialect(
    "json", parse_date_iso_time,
    lambda s: parse_amount(s, rounding=ROUND_HALF_UP),
    lambda line, parts: line.lower().startswith("date"),
    lambda n: n >= 3, lambda p: ";".join(p[1:-1]), lambda p: p[-1], dedupe=True,
)
TEXT = Dialect(
    "text", parse_date_iso_or_br,
    lambda s: parse_amount(s, rounding=ROUND_HALF_UP, trailing_minus=True, dot3=True),
    lambda line, parts: parts[0].lower() in ("date", "data"),
    lambda n: n in (3, 4), lambda p: p[1], lambda p: p[2],
)


def load(text, dx):
    """-> (lista de Transaction, linhas ignoradas)"""
    rows, errors, seen = [], 0, set()
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split(";")]
        if dx.is_header(line, parts):
            continue
        if not dx.valid_len(len(parts)):
            errors += 1
            continue
        d = dx.parse_date(parts[0])
        a = dx.parse_amount(dx.amount_field(parts))
        if d is None or a is None:
            errors += 1
            continue
        tx = Transaction(d, dx.description(parts), a)
        if dx.dedupe:
            if tx in seen:
                continue
            seen.add(tx)
        rows.append(tx)
    return rows, errors


def aggregate(rows, dx):
    """-> ({categoria: {mês: [n, total]}}, total geral)"""
    cats, grand = {}, 0
    for tx in rows:
        month = f"{tx.date.year:04d}-{tx.date.month:02d}"
        slot = cats.setdefault(categories.classify(tx, dx.fmt), {}).setdefault(month, [0, 0])
        slot[0] += 1
        slot[1] += tx.cents
        grand += tx.cents
    return cats, grand
