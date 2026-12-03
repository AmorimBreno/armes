from .errors import FormatError

_ESC = {"\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t"}


def escape(s: str) -> str:
    return "".join(_ESC.get(ch, ch) for ch in s)


def unescape(s: str) -> str:
    if "\\" not in s:
        return s
    out = s.replace("\\n", "\n").replace("\\r", "\r").replace("\\t", "\t").replace("\\\\", "\\")
    return out
