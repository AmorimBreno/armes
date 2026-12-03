from .errors import FormatError
from .escape import unescape
from .header import parse_header


def parse(data: bytes) -> dict:
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as e:
        raise FormatError(f"invalid utf-8: {e}") from None
    head, sep, body = text.partition("\n")
    if not sep:
        raise FormatError("missing header")
    records, size = parse_header(head)
    if len(body.encode("utf-8")) != size:
        raise FormatError("size mismatch")
    out = {}
    count = 0
    for line in body.split("\n"):
        if line.endswith("\r"):
            line = line[:-1]
        if not line:
            continue
        key, tab, value = line.partition("\t")
        if not tab:
            raise FormatError("record without tab")
        out[unescape(key)] = unescape(value)
        count += 1
    if count != records:
        raise FormatError(f"expected {records} records, found {count}")
    return out
