import contextvars
from contextlib import contextmanager

_tenant = contextvars.ContextVar("tenant", default="default")


def current_tenant():
    return _tenant.get()


@contextmanager
def use_tenant(name):
    token = _tenant.set(name)
    try:
        yield
    finally:
        _tenant.reset(token)
