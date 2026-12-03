import re

from .errors import TrackerError, NotFound, Invalid
from .portability import export_tasks, import_tasks
from .reports import summary, by_assignee
from .serialize import task_to_dict

_TASK = re.compile(r"^/tasks/(\d+)$")


class Api:
    def __init__(self, service):
        self.service = service

    def handle(self, method, path, body=None, query=None):
        query = query or {}
        try:
            return self._route(method, path, body, query)
        except TrackerError as e:
            return e.status, e.to_body()

    def _route(self, method, path, body, query):
        s = self.service
        if path == "/tasks":
            if method == "POST":
                return 201, task_to_dict(s.create(body))
            if method == "GET":
                status = query.get("status")
                return 200, {"tasks": [task_to_dict(t) for t in s.list(status)]}
        m = _TASK.match(path)
        if m:
            tid = int(m.group(1))
            if method == "GET":
                return 200, task_to_dict(s.get(tid))
            if method == "PATCH":
                return 200, task_to_dict(s.update(tid, body))
            if method == "DELETE":
                return 200, {"deleted": s.delete(tid)}
        if path == "/export" and method == "GET":
            return 200, export_tasks(s)
        if path == "/import" and method == "POST":
            return 200, import_tasks(s, body)
        if path == "/reports/summary" and method == "GET":
            return 200, summary(s)
        if path == "/reports/by-assignee" and method == "GET":
            return 200, by_assignee(s)
        raise NotFound()
