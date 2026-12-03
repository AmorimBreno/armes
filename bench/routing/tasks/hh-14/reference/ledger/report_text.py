from .pipeline import TEXT, aggregate, load


def _money(c):
    sign = "-" if c < 0 else ""
    reais = f"{abs(c) // 100:,}".replace(",", ".")
    return f"{sign}R$ {reais},{abs(c) % 100:02d}"


def text_report(text):
    rows, errors = load(text, TEXT)
    if not rows and not errors:
        return "Nenhuma transação.\n"
    cats, grand = aggregate(rows, TEXT)
    totals = {c: sum(v[1] for v in months.values()) for c, months in cats.items()}
    out = []
    for c in sorted(cats, key=lambda c: (-abs(totals[c]), c)):
        out.append(f"== {c} ({sum(v[0] for v in cats[c].values())}) ==")
        for month in sorted(cats[c]):
            n, total = cats[c][month]
            out.append(f"  {month}  {n:>3}  {_money(total):>14}")
        out.append("")
    out.append(f"TOTAL {_money(grand)}")
    if errors:
        out.append(f"Linhas ignoradas: {errors}")
    return "\n".join(out) + "\n"
