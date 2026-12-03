from .escape import escape
from .header import make_header


def serialize(records) -> bytes:
    lines = [f"{escape(k)}\t{escape(v)}\n" for k, v in records.items()]
    body = "".join(lines)
    return (make_header(len(lines), body) + body).encode("utf-8")
