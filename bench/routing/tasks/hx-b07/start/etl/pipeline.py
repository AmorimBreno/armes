import os

from etl.hooks import NullHooks
from etl.jsonio import dumps, read_lines
from etl.records import parse_line
from etl.summary import new_counters, render


def run(input_path, workdir, hooks=None):
    hooks = hooks or NullHooks()
    out = os.path.join(workdir, "out")
    os.makedirs(out, exist_ok=True)
    lines = read_lines(input_path)
    counters = new_counters()
    seen = set()
    with open(os.path.join(out, "result.jsonl"), "a", encoding="utf-8") as res, open(os.path.join(out, "rejected.jsonl"), "a", encoding="utf-8") as rej:
        for i, line in enumerate(lines):
            hooks.at("read", i)
            hooks.at("transform", i)
            kind, value = parse_line(line)
            hooks.at("load", i)
            counters["total_lines"] += 1
            if kind == "rejected":
                counters["rejected"] += 1
                rej.write(dumps({"line": i + 1, "reason": value}) + "\n")
            elif value["id"] in seen:
                counters["duplicates"] += 1
            else:
                seen.add(value["id"])
                counters["ok"] += 1
                counters["amount_cents_total"] += value["amount_cents"]
                cat = value["category"]
                counters["by_category"][cat] = counters["by_category"].get(cat, 0) + value["amount_cents"]
                res.write(dumps(value) + "\n")
            hooks.at("post_load", i)
            hooks.at("commit", i)
    hooks.at("finalize", len(lines))
    with open(os.path.join(out, "summary.json"), "w", encoding="utf-8") as f:
        f.write(render(counters))
    hooks.at("done", len(lines))
    return counters
