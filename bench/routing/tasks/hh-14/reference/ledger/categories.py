"""Registro de categorias. Cada categoria tem um predicado sobre a transação, uma prioridade e os formatos
de relatório em que vale (None = todos). Vence a de maior prioridade; empate -> ordem de registro."""
import re
from typing import NamedTuple

FORMATS = ("csv", "json", "text")


class Transaction(NamedTuple):
    date: object
    description: str
    cents: int


_REGISTRY = []  # (name, predicate, priority, formats, seq)
_seq = 0


def register(name, predicate, priority=0, formats=None):
    global _seq
    fmts = frozenset(FORMATS if formats is None else formats)
    if not fmts <= set(FORMATS):
        raise ValueError("formato desconhecido")
    _REGISTRY.append((name, predicate, priority, fmts, _seq))
    _seq += 1
    _REGISTRY.sort(key=lambda e: (-e[2], e[4]))


def unregister(name):
    _REGISTRY[:] = [e for e in _REGISTRY if e[0] != name]


# categoria final quando nenhuma registrada casa (depende do formato)
_FALLBACK = {
    "csv": lambda c: "receita" if c > 0 else "outros",
    "json": lambda c: "receita" if c > 0 else "outros",
    "text": lambda c: "receita" if c >= 0 else "outros",
}


def classify(tx, fmt):
    for name, pred, _prio, fmts, _s in _REGISTRY:
        if fmt in fmts and pred(tx):
            return name
    return _FALLBACK[fmt](tx.cents)


def _has(*words):
    return lambda tx: any(w in tx.description.lower() for w in words)


def _word(pattern):
    rx = re.compile(pattern, re.I)
    return lambda tx: bool(rx.search(tx.description))


_SUB = ("csv", "text")
register("transferencia", _has("pix"), 100, ("csv",))
register("transporte", _has("uber", "taxi", "99"), 90, _SUB)
register("transporte", _word(r"\b(uber|taxi|99)\b"), 90, ("json",))
register("alimentacao", _has("mercado", "super", "padaria"), 80, ("csv",))
register("alimentacao", _has("mercado", "super", "padaria", "feira"), 80, ("text",))
register("alimentacao", _word(r"\b(mercado|super|padaria)\b"), 80, ("json",))
register("moradia", _has("aluguel", "condominio"), 70, _SUB)
register("moradia", _word(r"\b(aluguel|condominio)\b"), 70, ("json",))
register("saude", _word(r"\b(farmacia|drogaria)\b"), 60, ("json",))
register("renda", _has("salario", "salário"), 50, ("csv",))
register("renda", _has("salario"), 50, ("text",))
register("renda", _word(r"\bsal[aá]rio\b"), 50, ("json",))
