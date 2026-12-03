from .errors import Invalid
from .models import STATUSES

TRANSITIONS = {
    "todo": {"todo", "doing", "done"},
    "doing": {"doing", "todo", "done"},
    "done": {"done", "todo", "doing"},
}


def validate_new(body):
    if not isinstance(body, dict):
        raise Invalid(field="body")
    title = body.get("title")
    if not isinstance(title, str) or not title.strip():
        raise Invalid(field="title")
    status = body.get("status", "todo")
    if status not in STATUSES:
        raise Invalid(field="status")
    assignee = body.get("assignee")
    if assignee is not None and not isinstance(assignee, str):
        raise Invalid(field="assignee")
    return {"title": title.strip(), "status": status, "assignee": assignee}


def validate_patch(task, body):
    if not isinstance(body, dict) or not body:
        raise Invalid(field="body")
    out = {}
    for k, v in body.items():
        if k == "title":
            if not isinstance(v, str) or not v.strip():
                raise Invalid(field="title")
            out[k] = v.strip()
        elif k == "status":
            if v not in STATUSES or v not in TRANSITIONS[task.status]:
                raise Invalid(field="status")
            out[k] = v
        elif k == "assignee":
            if v is not None and not isinstance(v, str):
                raise Invalid(field="assignee")
            out[k] = v
        else:
            raise Invalid(field=k)
    return out
