import datetime
import json
import re

_AMOUNT = re.compile(r"^-?\d+(\.\d{1,2})?$")
_FIELDS = ("id", "category", "amount", "ts")


def to_cents(text):
    neg = text.startswith("-")
    body = text.lstrip("-")
    whole, _, frac = body.partition(".")
    cents = int(whole) * 100 + int((frac + "00")[:2])
    return -cents if neg else cents


def parse_line(line):
    """Devolve ("ok", registro) ou ("rejected", motivo)."""
    try:
        obj = json.loads(line)
    except ValueError:
        return ("rejected", "bad_json")
    if not isinstance(obj, dict):
        return ("rejected", "bad_json")
    for f in _FIELDS:
        v = obj.get(f)
        if not isinstance(v, str) or not v.strip():
            return ("rejected", "missing:" + f)
    amount = obj["amount"].strip()
    if not _AMOUNT.match(amount):
        return ("rejected", "bad_amount")
    cents = to_cents(amount)
    if cents < 0:
        return ("rejected", "negative_amount")
    ts = obj["ts"]
    try:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", ts):
            raise ValueError
        datetime.date.fromisoformat(ts)
    except ValueError:
        return ("rejected", "bad_ts")
    return ("ok", {"id": obj["id"].strip(), "category": obj["category"].strip().lower(), "amount_cents": cents, "ts": ts})
