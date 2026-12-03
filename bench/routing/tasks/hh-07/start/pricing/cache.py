import functools
import time

_MISSING = object()


def _make_key(args, kwargs):
    return hash((args, tuple(sorted(kwargs.items()))))


def memoize(ttl=None, clock=time.monotonic):
    def deco(fn):
        store = {}
        info = {"hits": 0, "misses": 0}

        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            key = _make_key(args, kwargs)
            entry = store.get(key)
            now = clock()
            if entry is not None:
                value, created = entry
                if value is not None and (ttl is None or now - created < ttl):
                    info["hits"] += 1
                    return value
            info["misses"] += 1
            value = fn(*args, **kwargs)
            store[key] = (value, now)
            return value

        def cache_clear():
            store.clear()
            info["hits"] = info["misses"] = 0

        wrapper.cache_clear = cache_clear
        wrapper.cache_info = lambda: {"hits": info["hits"], "misses": info["misses"], "size": len(store)}
        return wrapper

    return deco
