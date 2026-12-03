from collections import Counter

from .serialize import task_to_dict


def summary(service):
    tasks = service.list()
    c = Counter(t.status for t in tasks)
    return {"total": len(tasks), "by_status": {s: c.get(s, 0) for s in ("todo", "doing", "done")}}


def by_assignee(service):
    out = {}
    for t in service.list():
        out.setdefault(t.assignee or "-", []).append(task_to_dict(t))
    return out
