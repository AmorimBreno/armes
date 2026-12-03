from .rows import prepare_rows


def export_csv(rows, sort_by="name", descending=False, min_qty=0):
    selected = prepare_rows(rows, sort_by, descending, min_qty, ci_name=True, none_key=0, stable_desc=True)
    lines = ["name,qty,price"]
    for r in selected:
        name = r["name"]
        if any(c in name for c in ',"\n'):
            name = '"' + name.replace('"', '""') + '"'
        price = "" if r.get("price") is None else f"{r['price']:.2f}"
        lines.append(f"{name},{r.get('qty', 0)},{price}")
    return "\n".join(lines) + "\n"


def export_tsv(rows, sort_by="name", descending=False, min_qty=0):
    selected = prepare_rows(rows, sort_by, descending, min_qty, ci_name=False, none_key=-1, stable_desc=True)
    lines = ["name\tqty\tprice"]
    for r in selected:
        name = r["name"].replace("\t", " ").replace("\n", " ")
        price = "-" if r.get("price") is None else f"{r['price']:.2f}"
        lines.append(f"{name}\t{r.get('qty', 0)}\t{price}")
    return "\n".join(lines) + "\n"


def export_markdown(rows, sort_by="name", descending=False, min_qty=0):
    selected = prepare_rows(rows, sort_by, descending, min_qty, ci_name=True, none_key=0, stable_desc=False)
    lines = ["| name | qty | price |", "| --- | --- | --- |"]
    total_qty = 0
    total_price = 0.0
    for r in selected:
        name = r["name"].replace("|", "\\|")
        price = "n/a" if r.get("price") is None else f"{r['price']:.2f}"
        lines.append(f"| {name} | {r.get('qty', 0)} | {price} |")
        total_qty += r.get("qty", 0)
        total_price += r.get("price") or 0.0
    lines.append(f"| **Total** | {total_qty} | {total_price:.2f} |")
    return "\n".join(lines) + "\n"
