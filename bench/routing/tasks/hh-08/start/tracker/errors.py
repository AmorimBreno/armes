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
