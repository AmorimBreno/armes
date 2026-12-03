import re
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_EVEN, ROUND_HALF_UP

_ISO = re.compile(r"(\d{4})-(\d{2})-(\d{2})")
_BR = re.compile(r"(\d{2})/(\d{2})/(\d{4})")
_ISO_TIME = re.compile(r"(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2})?)?")


def _mk(y, mo, d):
    try:
        return date(y, mo, d)
    except ValueError:
        return None


def parse_date_iso_or_br(s):
    s = s.strip()
    m = _ISO.fullmatch(s)
    if m:
        y, mo, d = map(int, m.groups())
        return _mk(y, mo, d)
    m = _BR.fullmatch(s)
    if not m:
        return None
    d, mo, y = map(int, m.groups())
    return _mk(y, mo, d)


def parse_date_iso_time(s):
    m = _ISO_TIME.fullmatch(s.strip())
    if not m:
        return None
    y, mo, d = map(int, m.groups())
    return _mk(y, mo, d)


def parse_amount(s, *, rounding, parens=False, trailing_minus=False, dot3=False):
    s = s.strip()
    neg = False
    if parens and s.startswith("(") and s.endswith(")"):
        neg = True
        s = s[1:-1].strip()
    if trailing_minus and s.endswith("-"):
        neg = True
        s = s[:-1].strip()
    if s.startswith("-"):
        neg = True
        s = s[1:].strip()
    if s.upper().startswith("R$"):
        s = s[2:].strip()
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    elif s.count(".") > 1:
        s = s.replace(".", "")
    elif dot3 and "." in s and len(s.split(".")[1]) == 3:
        s = s.replace(".", "")
    try:
        v = Decimal(s)
    except InvalidOperation:
        return None
    if not v.is_finite():
        return None
    cents = int((v * 100).quantize(Decimal(1), rounding=rounding))
    return -cents if neg else cents
