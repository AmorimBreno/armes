import re

from .errors import FormatError

_RE = re.compile(r"^#kv1 records=(\d+) bytes=(\d+)$")


def make_header(records: int, body: str) -> str:
    return f"#kv1 records={records} bytes={len(body.encode('utf-8'))}\n"


def parse_header(line: str):
    m = _RE.match(line)
    if not m:
        raise FormatError("bad header")
    return int(m.group(1)), int(m.group(2))
