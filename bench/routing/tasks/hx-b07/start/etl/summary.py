import json


def new_counters():
    return {"total_lines": 0, "ok": 0, "rejected": 0, "duplicates": 0, "amount_cents_total": 0, "by_category": {}}


def render(counters):
    return json.dumps(counters, sort_keys=True, indent=2) + "\n"
