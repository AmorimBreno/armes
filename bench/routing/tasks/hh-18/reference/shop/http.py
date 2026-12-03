import json
import re
from dataclasses import dataclass, field

from .errors import ApiError
from .idempotency import IdempotencyGuard, valid_key
from .payments import GatewayTimeout


@dataclass
class Request:
    method: str
    path: str
    headers: dict = field(default_factory=dict)
    body: object = None
    account: str = "anon"

    def header(self, name, default=None):
        for k, v in self.headers.items():
            if k.lower() == name.lower():
                return v
        return default


@dataclass
class Response:
    status: int
    body: object
    headers: dict = field(default_factory=dict)


class App:
    def __init__(self, orders, clock):
        self.orders = orders
        self.guard = IdempotencyGuard(clock)
        self.routes = [
            ("POST", re.compile(r"^/orders$"), lambda r: self.orders.create(r.account, r.body)),
            ("POST", re.compile(r"^/orders/([^/]+)/pay$"), lambda r, oid: self.orders.pay(r.account, oid, r.body)),
            ("GET", re.compile(r"^/orders/([^/]+)$"), lambda r, oid: self.orders.get(r.account, oid)),
        ]

    def _match(self, req):
        for method, rx, fn in self.routes:
            m = rx.match(req.path) if method == req.method else None
            if m:
                return fn, m.groups()
        return None

    def _run(self, fn, groups, req):
        try:
            status, body = fn(req, *groups)
        except ApiError as e:
            return Response(e.status, {"error": e.code, "message": str(e)})
        except GatewayTimeout:
            return Response(502, {"error": "gateway_timeout", "message": "gateway timed out"})
        except Exception:
            return Response(500, {"error": "internal", "message": "internal error"})
        return Response(status, body)

    def handle(self, req: Request) -> Response:
        found = self._match(req)
        if found is None:
            return Response(404, {"error": "not_found", "message": "no such route"})
        fn, groups = found
        key = req.header("Idempotency-Key")
        if req.method != "POST" or key is None:
            return self._run(fn, groups, req)
        if not valid_key(key):
            return Response(400, {"error": "invalid_idempotency_key", "message": "invalid Idempotency-Key"})
        scope = (req.account, key)
        fp = (req.method, req.path, json.dumps(req.body, sort_keys=True, separators=(",", ":")))
        verdict, stored = self.guard.begin(scope, fp)
        if verdict == "reuse":
            return Response(422, {"error": "idempotency_key_reuse", "message": "key already used with a different request"})
        if verdict == "busy":
            return Response(409, {"error": "request_in_progress", "message": "request in progress"}, {"Retry-After": "1"})
        if verdict == "replay":
            status, body, headers = stored
            return Response(status, body, {**headers, "Idempotent-Replay": "true"})
        done = False
        try:
            resp = self._run(fn, groups, req)
            if resp.status < 500:
                self.guard.complete(scope, resp.status, resp.body, resp.headers)
                done = True
            return resp
        finally:
            if not done:
                self.guard.release(scope)
