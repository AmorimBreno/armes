from .errors import Invalid
from .serialize import task_to_dict
from .validation import validate_new


def export_tasks(service):
    return {"version": 1, "tasks": [task_to_dict(t) for t in service.list()]}


def import_tasks(service, payload):
    if not isinstance(payload, dict) or not isinstance(payload.get("tasks"), list):
        raise Invalid(field="tasks")
    version = payload.get("version", 1)
    if version != 1:
        raise Invalid(field="version")
    parsed = []
    for raw in payload["tasks"]:
        if not isinstance(raw, dict) or not isinstance(raw.get("id"), int):
            raise Invalid(field="tasks")
        parsed.append((raw["id"], validate_new(raw)))
    created = {}
    for old_id, data in parsed:
        t = service.repo.add(**data)
        service.bus.emit("task.created", {"id": t.id})
        created[str(old_id)] = t.id
    return {"created": created}
