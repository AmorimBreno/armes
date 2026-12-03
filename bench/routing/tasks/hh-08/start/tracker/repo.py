from .models import Task


class TaskRepo:
    def __init__(self):
        self._tasks = {}
        self._next = 1

    def add(self, title, status="todo", assignee=None):
        t = Task(self._next, title, status, assignee)
        self._tasks[t.id] = t
        self._next += 1
        return t.copy()

    def get(self, task_id):
        t = self._tasks.get(task_id)
        return t.copy() if t else None

    def save(self, task):
        self._tasks[task.id] = task.copy()

    def delete(self, task_id):
        return self._tasks.pop(task_id, None) is not None

    def all(self):
        return [self._tasks[k].copy() for k in sorted(self._tasks)]
