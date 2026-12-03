import heapq

from .errors import NotFound, SelfDependency, Cycle, Blocked, DependentsStarted, HasDependents
from .serialize import open_blockers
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

    def lookup(self, task_id):
        return self.repo.get(task_id)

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

    def dependents(self, task_id):
        return [t.id for t in self.repo.all() if task_id in t.blocked_by]

    def update(self, task_id, body):
        t = self._need(task_id)
        changes = validate_patch(t, body)
        new_status = changes.get("status")
        if new_status in ("doing", "done"):
            blockers = open_blockers(t, self.lookup)
            if blockers:
                raise Blocked(blockers=blockers)
        if t.status == "done" and new_status in ("todo", "doing"):
            started = [d for d in self.dependents(task_id) if self.repo.get(d).status in ("doing", "done")]
            if started:
                raise DependentsStarted(dependents=started)
        for k, v in changes.items():
            setattr(t, k, v)
        self.repo.save(t)
        self.bus.emit("task.updated", {"id": t.id, "fields": sorted(changes)})
        return t

    def _emit_blockers(self, t):
        self.bus.emit("task.blockers_changed", {"id": t.id, "blocked_by": sorted(t.blocked_by)})

    def _reaches(self, start, target):
        seen, stack = set(), [start]
        while stack:
            cur = stack.pop()
            if cur == target:
                return True
            if cur in seen:
                continue
            seen.add(cur)
            node = self.repo.get(cur)
            if node:
                stack.extend(node.blocked_by)
        return False

    def add_blocker(self, task_id, other_id):
        t = self._need(task_id)
        o = self._need(other_id)
        if task_id == other_id:
            raise SelfDependency()
        if other_id in t.blocked_by:
            return t
        if t.status in ("doing", "done") and o.status != "done":
            raise Blocked(blockers=[other_id])
        if self._reaches(other_id, task_id):
            raise Cycle()
        t.blocked_by.add(other_id)
        self.repo.save(t)
        self._emit_blockers(t)
        return t

    def remove_blocker(self, task_id, other_id):
        t = self._need(task_id)
        self._need(other_id)
        if other_id in t.blocked_by:
            t.blocked_by.discard(other_id)
            self.repo.save(t)
            self._emit_blockers(t)
        return t

    def delete(self, task_id, unlink=False):
        self._need(task_id)
        deps = self.dependents(task_id)
        if deps and not unlink:
            raise HasDependents(dependents=deps)
        for d in deps:
            dt = self.repo.get(d)
            dt.blocked_by.discard(task_id)
            self.repo.save(dt)
            self._emit_blockers(dt)
        self.repo.delete(task_id)
        self.bus.emit("task.deleted", {"id": task_id})
        return task_id

    def ready(self):
        return [t for t in self.repo.all() if t.status == "todo" and not open_blockers(t, self.lookup)]

    def plan(self):
        pending = {t.id: t for t in self.repo.all() if t.status != "done"}
        indeg = {i: len([b for b in t.blocked_by if b in pending]) for i, t in pending.items()}
        heap = [i for i, d in indeg.items() if d == 0]
        heapq.heapify(heap)
        out = []
        while heap:
            i = heapq.heappop(heap)
            out.append(pending[i])
            for j, t in pending.items():
                if i in t.blocked_by:
                    indeg[j] -= 1
                    if indeg[j] == 0:
                        heapq.heappush(heap, j)
        return out
