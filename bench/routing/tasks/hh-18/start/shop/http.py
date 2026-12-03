import re
from dataclasses import dataclass, field

from .errors import ApiError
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
    def __init__(self, orders):
        self.orders = orders
        self.routes = [
            ("POST", re.compile(r"^/orders$"), lambda r: self.orders.create(r.account, r.body)),
            ("POST", re.compile(r"^/orders/([^/]+)/pay$"), lambda r, oid: self.orders.pay(r.account, oid, r.body)),
            ("GET", re.compile(r"^/orders/([^/]+)$"), lambda r, oid: self.orders.get(r.account, oid)),
        ]

    def handle(self, req: Request) -> Response:
        for method, rx, fn in self.routes:
            m = rx.match(req.path) if method == req.method else None
            if m:
                try:
                    status, body = fn(req, *m.groups())
                except ApiError as e:
                    return Response(e.status, {"error": e.code, "message": str(e)})
                except GatewayTimeout:
                    return Response(502, {"error": "gateway_timeout", "message": "gateway timed out"})
                except Exception:
                    return Response(500, {"error": "internal", "message": "internal error"})
                return Response(status, body)
        return Response(404, {"error": "not_found", "message": "no such route"})
