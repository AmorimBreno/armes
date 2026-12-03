from .errors import NotFound
from .validation import validate_new, validate_patch


class TaskService:
    def __init__(self, repo, bus):
        self.repo = repo
        self.bus = bus

    def _need(self, task_id):
        t = self.repo.get(task_id)
        if t is None:
            raise NotFound()
        return t

    def create(self, body):
        data = validate_new(body)
        t = self.repo.add(**data)
        self.bus.emit("task.created", {"id": t.id})
        return t

    def get(self, task_id):
        return self._need(task_id)

    def list(self, status=None):
        ts = self.repo.all()
        if status is not None:
            ts = [t for t in ts if t.status == status]
        return ts

    def update(self, task_id, body):
        t = self._need(task_id)
        changes = validate_patch(t, body)
        for k, v in changes.items():
            setattr(t, k, v)
        self.repo.save(t)
        self.bus.emit("task.updated", {"id": t.id, "fields": sorted(changes)})
        return t

    def delete(self, task_id):
        self._need(task_id)
        self.repo.delete(task_id)
        self.bus.emit("task.deleted", {"id": task_id})
        return task_id
