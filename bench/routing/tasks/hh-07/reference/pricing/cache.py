import copy
import functools
import time

from .context import current_tenant

_MISSING = object()


def _freeze(v):
    if isinstance(v, dict):
        return ("__dict__", frozenset((_freeze(k), _freeze(x)) for k, x in v.items()))
    if isinstance(v, (list, tuple)):
        return ("__seq__", type(v).__name__, tuple(_freeze(x) for x in v))
    if isinstance(v, (set, frozenset)):
        return ("__set__", frozenset(_freeze(x) for x in v))
    try:
        hash(v)
        return v
    except TypeError:
        return ("__repr__", type(v).__name__, repr(v))


def _make_key(args, kwargs):
    return (
        current_tenant(),
        tuple(_freeze(a) for a in args),
        tuple(sorted((k, _freeze(v)) for k, v in kwargs.items())),
    )


def memoize(ttl=None, clock=time.monotonic):
    def deco(fn):
        store = {}
        info = {"hits": 0, "misses": 0}

        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            key = _make_key(args, kwargs)
            now = clock()
            entry = store.get(key, _MISSING)
            if entry is not _MISSING:
                value, created = entry
                if ttl is None or now - created < ttl:
                    info["hits"] += 1
                    return copy.deepcopy(value)
            info["misses"] += 1
            value = fn(*args, **kwargs)
            store[key] = (copy.deepcopy(value), now)
            return value

        def cache_clear():
            store.clear()
            info["hits"] = info["misses"] = 0

        wrapper.cache_clear = cache_clear
        wrapper.cache_info = lambda: {"hits": info["hits"], "misses": info["misses"], "size": len(store)}
        return wrapper

    return deco
