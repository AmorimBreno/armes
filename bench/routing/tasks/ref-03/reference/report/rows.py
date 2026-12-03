def prepare_rows(rows, sort_by, descending, min_qty, *, ci_name, none_key, stable_desc):
    selected = [r for r in rows if r.get("qty", 0) >= min_qty]
    if sort_by == "name":
        key = (lambda r: r["name"].lower()) if ci_name else (lambda r: r["name"])
    else:
        key = lambda r: r.get(sort_by) if r.get(sort_by) is not None else none_key
    if stable_desc:
        return sorted(selected, key=key, reverse=descending)
    selected = sorted(selected, key=key)
    return list(reversed(selected)) if descending else selected
