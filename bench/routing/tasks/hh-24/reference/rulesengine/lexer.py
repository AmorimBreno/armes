import re

from .errors import RuleSyntaxError

_SPEC = [
    ("WS", r"\s+"),
    ("NUM", r"-?\d+(?:\.\d+)?"),
    ("STR", r"\"(?:[^\"\\]|\\.)*\"|'(?:[^'\\]|\\.)*'"),
    ("KW", r"(?:and|or|not|in|true|false|null)(?![A-Za-z0-9_.])"),
    ("NAME", r"[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)*"),
    ("OP", r"==|!=|<=|>=|<|>"),
    ("LP", r"\("),
    ("RP", r"\)"),
    ("LB", r"\["),
    ("RB", r"\]"),
    ("COMMA", r","),
]
_RE = re.compile("|".join(f"(?P<{k}>{v})" for k, v in _SPEC))
_ESC = {"n": "\n", "t": "\t"}


def _unquote(raw):
    body = raw[1:-1]
    return re.sub(r"\\(.)", lambda m: _ESC.get(m.group(1), m.group(1)), body, flags=re.S)


def tokenize(src):
    pos = 0
    out = []
    while pos < len(src):
        m = _RE.match(src, pos)
        if not m:
            raise RuleSyntaxError(f"unexpected character {src[pos]!r} at {pos}")
        kind = m.lastgroup
        text = m.group()
        pos = m.end()
        if kind == "WS":
            continue
        if kind == "NUM":
            out.append(("NUM", float(text) if "." in text else int(text)))
        elif kind == "STR":
            out.append(("STR", _unquote(text)))
        else:
            out.append((kind, text))
    out.append(("EOF", None))
    return out
