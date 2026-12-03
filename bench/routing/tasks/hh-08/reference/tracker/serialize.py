def open_blockers(task, lookup):
    out = []
    for b in sorted(task.blocked_by):
        other = lookup(b)
        if other is None or other.status != "done":
            out.append(b)
    return out


def task_to_dict(task, lookup):
    return {
        "id": task.id,
        "title": task.title,
        "status": task.status,
        "assignee": task.assignee,
        "blocked_by": sorted(task.blocked_by),
        "blocked": bool(open_blockers(task, lookup)),
    }
