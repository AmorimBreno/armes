import json

from .pipeline import JSON, aggregate, load


def json_report(text):
    rows, errors = load(text, JSON)
    cats, grand = aggregate(rows, JSON)
    nested = {c: {m: {"count": n, "total": t} for m, (n, t) in months.items()} for c, months in cats.items()}
    result = {"categories": nested, "count": len(rows), "grand_total": grand, "skipped": errors}
    return json.dumps(result, sort_keys=True, indent=2, ensure_ascii=False)
