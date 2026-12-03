import json
import re
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

_DATE = re.compile(r"(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2})?)?")


def _parse_date(s):
    m = _DATE.fullmatch(s.strip())
    if not m:
        return None
    y, mo, d = map(int, m.groups())
    try:
        return date(y, mo, d)
    except ValueError:
        return None


def _parse_amount(s):
    s = s.strip()
    neg = False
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
    try:
        v = Decimal(s)
    except InvalidOperation:
        return None
    if not v.is_finite():
        return None
    cents = int((v * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return -cents if neg else cents


def _category(desc, cents):
    if re.search(r"\b(uber|taxi|99)\b", desc, re.I):
        return "transporte"
    if re.search(r"\b(mercado|super|padaria)\b", desc, re.I):
        return "alimentacao"
    if re.search(r"\b(aluguel|condominio)\b", desc, re.I):
        return "moradia"
    if re.search(r"\b(farmacia|drogaria)\b", desc, re.I):
        return "saude"
    if re.search(r"\bsal[aá]rio\b", desc, re.I):
        return "renda"
    return "receita" if cents > 0 else "outros"


def json_report(text):
    rows = []
    errors = 0
    seen = set()
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.lower().startswith("date"):
            continue
        parts = [p.strip() for p in line.split(";")]
        if len(parts) < 3:
            errors += 1
            continue
        d = _parse_date(parts[0])
        a = _parse_amount(parts[-1])
        if d is None or a is None:
            errors += 1
            continue
        desc = ";".join(parts[1:-1])
        key = (d, desc, a)
        if key in seen:
            continue
        seen.add(key)
        rows.append((d, desc, a))
    cats = {}
    grand = 0
    for d, desc, cents in rows:
        month = f"{d.year:04d}-{d.month:02d}"
        slot = cats.setdefault(_category(desc, cents), {}).setdefault(month, {"count": 0, "total": 0})
        slot["count"] += 1
        slot["total"] += cents
        grand += cents
    result = {"categories": cats, "count": len(rows), "grand_total": grand, "skipped": errors}
    return json.dumps(result, sort_keys=True, indent=2, ensure_ascii=False)
