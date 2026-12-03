class TrackerError(Exception):
    status = 400
    code = "bad_request"

    def __init__(self, **extra):
        super().__init__(self.code)
        self.extra = extra

    def to_body(self):
        return {"error": self.code, **self.extra}


class NotFound(TrackerError):
    status = 404
    code = "not_found"


class Invalid(TrackerError):
    status = 422
    code = "invalid"


class Conflict(TrackerError):
    status = 409
    code = "conflict"


class SelfDependency(TrackerError):
    status = 422
    code = "self_dependency"


class Cycle(TrackerError):
    status = 409
    code = "cycle"


class Blocked(TrackerError):
    status = 409
    code = "blocked"


class DependentsStarted(TrackerError):
    status = 409
    code = "dependents_started"


class HasDependents(TrackerError):
    status = 409
    code = "has_dependents"


class InvalidImport(TrackerError):
    status = 422
    code = "invalid_import"
