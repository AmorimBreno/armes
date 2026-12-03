from .pipeline import CSV, aggregate, load


def _fmt(c):
    sign = "-" if c < 0 else ""
    return f"{sign}{abs(c) // 100}.{abs(c) % 100:02d}"


def csv_report(text):
    rows, errors = load(text, CSV)
    cats, grand = aggregate(rows, CSV)
    out = ["category,month,count,total"]
    for cat in sorted(cats):
        for month in sorted(cats[cat]):
            n, total = cats[cat][month]
            out.append(f"{cat},{month},{n},{_fmt(total)}")
    out.append(f"TOTAL,,{len(rows)},{_fmt(grand)}")
    if errors:
        out.append(f"# skipped {errors}")
    return "\n".join(out) + "\n"
