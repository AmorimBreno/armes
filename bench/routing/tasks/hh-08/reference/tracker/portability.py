from .errors import Invalid, InvalidImport
from .serialize import task_to_dict
from .validation import validate_new


def export_tasks(service):
    return {"version": 2, "tasks": [task_to_dict(t, service.lookup) for t in service.list()]}


def _has_cycle(graph):
    state = {}
    for root in graph:
        if root in state:
            continue
        stack = [(root, iter(graph[root]))]
        state[root] = 1
        while stack:
            node, it = stack[-1]
            for nxt in it:
                s = state.get(nxt)
                if s == 1:
                    return True
                if s is None:
                    state[nxt] = 1
                    stack.append((nxt, iter(graph[nxt])))
                    break
            else:
                state[node] = 2
                stack.pop()
    return False


def import_tasks(service, payload):
    if not isinstance(payload, dict) or not isinstance(payload.get("tasks"), list):
        raise Invalid(field="tasks")
    version = payload.get("version", 1)
    if version not in (1, 2):
        raise Invalid(field="version")
    parsed = []
    for raw in payload["tasks"]:
        if not isinstance(raw, dict) or not isinstance(raw.get("id"), int) or isinstance(raw.get("id"), bool):
            raise Invalid(field="tasks")
        deps = raw.get("blocked_by", []) if version == 2 else []
        if not isinstance(deps, list) or not all(isinstance(d, int) and not isinstance(d, bool) for d in deps):
            raise InvalidImport()
        parsed.append((raw["id"], validate_new(raw), set(deps)))
    ids = {p[0] for p in parsed}
    graph = {}
    for old_id, _, deps in parsed:
        if old_id in deps or not deps <= ids:
            raise InvalidImport()
        graph[old_id] = deps
    if _has_cycle(graph):
        raise InvalidImport()
    created = {}
    new_tasks = []
    for old_id, data, deps in parsed:
        t = service.repo.add(**data)
        service.bus.emit("task.created", {"id": t.id})
        created[old_id] = t.id
        new_tasks.append((t, deps))
    for t, deps in new_tasks:
        if deps:
            t.blocked_by = {created[d] for d in deps}
            service.repo.save(t)
    for t, deps in sorted(new_tasks, key=lambda p: p[0].id):
        if deps:
            service._emit_blockers(t)
    return {"created": {str(k): v for k, v in created.items()}}
