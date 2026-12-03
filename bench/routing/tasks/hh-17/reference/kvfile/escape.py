from .errors import FormatError

_ESC = {"\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t"}
_UNESC = {"\\": "\\", "n": "\n", "r": "\r", "t": "\t"}


def escape(s: str) -> str:
    return "".join(_ESC.get(ch, ch) for ch in s)


def unescape(s: str) -> str:
    if "\\" not in s:
        return s
    out = []
    i = 0
    n = len(s)
    while i < n:
        ch = s[i]
        if ch != "\\":
            out.append(ch)
            i += 1
            continue
        if i + 1 >= n or s[i + 1] not in _UNESC:
            raise FormatError("invalid escape")
        out.append(_UNESC[s[i + 1]])
        i += 2
    return "".join(out)
