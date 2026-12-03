import re
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_EVEN


def _parse_date(s):
    s = s.strip()
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        y, mo, d = map(int, m.groups())
    else:
        m = re.fullmatch(r"(\d{2})/(\d{2})/(\d{4})", s)
        if not m:
            return None
        d, mo, y = map(int, m.groups())
    try:
        return date(y, mo, d)
    except ValueError:
        return None


def _parse_amount(s):
    s = s.strip()
    neg = False
    if s.startswith("(") and s.endswith(")"):
        neg = True
        s = s[1:-1].strip()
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
    elif "." in s and len(s.split(".")[1]) == 3:
        s = s.replace(".", "")
    try:
        v = Decimal(s)
    except InvalidOperation:
        return None
    if not v.is_finite():
        return None
    cents = int((v * 100).quantize(Decimal(1), rounding=ROUND_HALF_EVEN))
    return -cents if neg else cents


def _category(desc, cents):
    d = desc.lower()
    if "pix" in d:
        return "transferencia"
    if "uber" in d or "taxi" in d or "99" in d:
        return "transporte"
    if "mercado" in d or "super" in d or "padaria" in d:
        return "alimentacao"
    if "aluguel" in d or "condominio" in d:
        return "moradia"
    if "salario" in d or "salário" in d:
        return "renda"
    return "receita" if cents > 0 else "outros"


def _fmt(c):
    sign = "-" if c < 0 else ""
    return f"{sign}{abs(c) // 100}.{abs(c) % 100:02d}"


def csv_report(text):
    rows = []
    errors = 0
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.lower().startswith("date;"):
            continue
        parts = [p.strip() for p in line.split(";")]
        if len(parts) != 3:
            errors += 1
            continue
        d = _parse_date(parts[0])
        a = _parse_amount(parts[2])
        if d is None or a is None:
            errors += 1
            continue
        rows.append((d, parts[1], a))
    agg = {}
    grand = 0
    for d, desc, cents in rows:
        key = (_category(desc, cents), f"{d.year:04d}-{d.month:02d}")
        slot = agg.setdefault(key, [0, 0])
        slot[0] += 1
        slot[1] += cents
        grand += cents
    out = ["category,month,count,total"]
    for (cat, month) in sorted(agg):
        n, total = agg[(cat, month)]
        out.append(f"{cat},{month},{n},{_fmt(total)}")
    out.append(f"TOTAL,,{len(rows)},{_fmt(grand)}")
    if errors:
        out.append(f"# skipped {errors}")
    return "\n".join(out) + "\n"
