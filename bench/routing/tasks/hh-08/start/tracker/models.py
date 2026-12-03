from dataclasses import dataclass, field

STATUSES = ("todo", "doing", "done")


@dataclass
class Task:
    id: int
    title: str
    status: str = "todo"
    assignee: str | None = None
    blocked_by: set = field(default_factory=set)

    def copy(self):
        return Task(self.id, self.title, self.status, self.assignee, set(self.blocked_by))
