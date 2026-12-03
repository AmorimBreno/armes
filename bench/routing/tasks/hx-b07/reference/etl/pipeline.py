import json
import os

from etl import state as st
from etl.hooks import NullHooks
from etl.jsonio import dumps, read_lines
from etl.records import parse_line
from etl.summary import new_counters, render


def run(input_path, workdir, hooks=None):
    hooks = hooks or NullHooks()
    out = os.path.join(workdir, "out")
    os.makedirs(out, exist_ok=True)
    res_path = os.path.join(out, "result.jsonl")
    rej_path = os.path.join(out, "rejected.jsonl")
    sum_path = os.path.join(out, "summary.json")
    state_path = os.path.join(workdir, "state.json")
    lines = read_lines(input_path)

    s = st.load(state_path) or {"next": 0, "res_bytes": 0, "rej_bytes": 0, "counters": new_counters(), "done": False}
    if s["done"]:
        return s["counters"]
    # descarta qualquer escrita não confirmada (inclusive linha parcial)
    st.truncate_to(res_path, s["res_bytes"])
    st.truncate_to(rej_path, s["rej_bytes"])
    counters = s["counters"]
    seen = set()
    with open(res_path, encoding="utf-8") as f:
        for row in f:
            seen.add(json.loads(row)["id"])

    for i in range(s["next"], len(lines)):
        hooks.at("read", i)
        hooks.at("transform", i)
        kind, value = parse_line(lines[i])
        hooks.at("load", i)
        counters["total_lines"] += 1
        res_text = rej_text = ""
        if kind == "rejected":
            counters["rejected"] += 1
            rej_text = dumps({"line": i + 1, "reason": value}) + "\n"
        elif value["id"] in seen:
            counters["duplicates"] += 1
        else:
            seen.add(value["id"])
            counters["ok"] += 1
            counters["amount_cents_total"] += value["amount_cents"]
            cat = value["category"]
            counters["by_category"][cat] = counters["by_category"].get(cat, 0) + value["amount_cents"]
            res_text = dumps(value) + "\n"
        if res_text:
            st.append_durable(res_path, res_text)
        if rej_text:
            st.append_durable(rej_path, rej_text)
        s["res_bytes"] += len(res_text.encode("utf-8"))
        s["rej_bytes"] += len(rej_text.encode("utf-8"))
        hooks.at("post_load", i)
        s["next"] = i + 1
        s["counters"] = counters
        st.atomic_write(state_path, json.dumps(s, sort_keys=True))
        hooks.at("commit", i)

    hooks.at("finalize", len(lines))
    st.atomic_write(sum_path, render(counters))
    s["done"] = True
    st.atomic_write(state_path, json.dumps(s, sort_keys=True))
    hooks.at("done", len(lines))
    return counters
