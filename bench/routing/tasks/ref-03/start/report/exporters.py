def export_csv(rows, sort_by="name", descending=False, min_qty=0):
    selected = [r for r in rows if r.get("qty", 0) >= min_qty]
    if sort_by == "name":
        selected = sorted(selected, key=lambda r: r["name"].lower(), reverse=descending)
    else:
        selected = sorted(
            selected,
            key=lambda r: r.get(sort_by) if r.get(sort_by) is not None else 0,
            reverse=descending,
        )
    lines = ["name,qty,price"]
    for r in selected:
        name = r["name"]
        if any(c in name for c in ',"\n'):
            name = '"' + name.replace('"', '""') + '"'
        price = "" if r.get("price") is None else f"{r['price']:.2f}"
        lines.append(f"{name},{r.get('qty', 0)},{price}")
    return "\n".join(lines) + "\n"


def export_tsv(rows, sort_by="name", descending=False, min_qty=0):
    selected = [r for r in rows if r.get("qty", 0) >= min_qty]
    if sort_by == "name":
        selected = sorted(selected, key=lambda r: r["name"], reverse=descending)
    else:
        selected = sorted(
            selected,
            key=lambda r: r.get(sort_by) if r.get(sort_by) is not None else -1,
            reverse=descending,
        )
    lines = ["name\tqty\tprice"]
    for r in selected:
        name = r["name"].replace("\t", " ").replace("\n", " ")
        price = "-" if r.get("price") is None else f"{r['price']:.2f}"
        lines.append(f"{name}\t{r.get('qty', 0)}\t{price}")
    return "\n".join(lines) + "\n"


def export_markdown(rows, sort_by="name", descending=False, min_qty=0):
    selected = [r for r in rows if r.get("qty", 0) >= min_qty]
    if sort_by == "name":
        selected = sorted(selected, key=lambda r: r["name"].lower())
    else:
        selected = sorted(
            selected,
            key=lambda r: r.get(sort_by) if r.get(sort_by) is not None else 0,
        )
    if descending:
        selected = list(reversed(selected))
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
